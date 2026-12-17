import { queuePageView } from '@/lib/counters/buffer';
import { NextRequest } from 'next/server';
import { dailyPseudonym } from '@/lib/privacy/pseudonym';
import { clientIp, clientIpFromHeaders } from '@/lib/client-ip';
import { prisma } from '@udyaibase/database';

// Parse user agent to detect device type
function getDeviceType(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
    return 'TABLET';
  }
  if (/mobile|iphone|ipod|blackberry|opera mini|iemobile|wpdesktop/i.test(ua)) {
    return 'MOBILE';
  }
  return 'DESKTOP';
}

// Parse user agent to detect browser
function getBrowser(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (ua.includes('edg/')) return 'Edge';
  if (ua.includes('chrome/')) return 'Chrome';
  if (ua.includes('safari/') && !ua.includes('chrome')) return 'Safari';
  if (ua.includes('firefox/')) return 'Firefox';
  if (ua.includes('opera/') || ua.includes('opr/')) return 'Opera';
  return 'Other';
}

// Parse user agent to detect OS
function getOS(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (ua.includes('win')) return 'Windows';
  if (ua.includes('mac')) return 'macOS';
  if (ua.includes('linux')) return 'Linux';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
  return 'Other';
}

// Determine traffic source from referrer
function getTrafficSource(referrer: string | null): string {
  if (!referrer) return 'DIRECT';
  
  const ref = referrer.toLowerCase();
  
  // Search engines
  if (ref.includes('google.') || ref.includes('bing.') || ref.includes('yahoo.') || 
      ref.includes('duckduckgo.') || ref.includes('baidu.')) {
    return 'SEARCH';
  }
  
  // Social media
  if (ref.includes('facebook.') || ref.includes('twitter.') ||
      /(\.|\/\/)x\.com(\/|$)/.test(ref) ||
      ref.includes('linkedin.') || ref.includes('instagram.') || ref.includes('reddit.') ||
      ref.includes('youtube.') || ref.includes('tiktok.')) {
    return 'SOCIAL';
  }
  
  // Email
  if (ref.includes('mail.') || ref.includes('email.') || ref.includes('newsletter')) {
    return 'EMAIL';
  }
  
  return 'REFERRAL';
}

// Track page view - accepts NextRequest for API routes
export async function trackPageView(pathname: string, request?: NextRequest) {
  try {
    let userAgent = '';
    let referrer: string | null = null;
    let ip = 'unknown';

    if (request) {
      // Called from API route - use request headers
      userAgent = request.headers.get('user-agent') || '';
      referrer = request.headers.get('referer') || request.headers.get('referrer') || null;
      ip = clientIp(request);
    } else {
      // Called from server component - use headers() function
      const { headers } = await import('next/headers');
      const headersList = await headers();
      userAgent = headersList.get('user-agent') || '';
      referrer = headersList.get('referer') || headersList.get('referrer') || null;
      ip = clientIpFromHeaders(headersList as unknown as Headers);
    }
    
    // Anonymous stand-ins that change every day and can't be turned back into an IP address (lib/privacy/pseudonym).
    const sessionHash = dailyPseudonym(`${ip}-${userAgent}`);
    const ipHash = dailyPseudonym(ip);
    
    const device = getDeviceType(userAgent);
    const browser = getBrowser(userAgent);
    const os = getOS(userAgent);
    const source = getTrafficSource(referrer);
    
    const row = {
      id: `pv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      pathname, referrer, source, device, browser, os, sessionHash, ipHash,
      createdAt: new Date().toISOString(),
    };
    // Normal path: queue it in Redis; a scheduled job saves page views in batches (lib/counters/buffer.ts).
    if (await queuePageView(row)) return;

    // Without Redis: create the page view record directly.
    await prisma.pageView.create({
      data: {
        id: row.id,
        pathname,
        referrer,
        source,
        device,
        browser,
        os,
        sessionHash,
        ipHash,
        // The full browser string is not kept: device, browser and OS above are all the counts need.
        userAgent: null,
        bounced: false,
      },
    });
  } catch (error) {
    // Silently fail - don't break the page if analytics fails
    console.error('Analytics tracking error:', error);
  }
}

// Track article view (increment viewCount)
export async function trackArticleView(articleId: string) {
  try {
    await prisma.article.update({
      where: { id: articleId },
      data: {
        viewCount: {
          increment: 1,
        },
      },
    });
  } catch (error) {
    console.error('Article view tracking error:', error);
  }
}

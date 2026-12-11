/**
 * SEO Utilities for Udyaibase
 * Helper functions for schema generation, FAQ creation, and SEO optimization
 */

export interface StartupData {
  name: string;
  slug: string;
  description: string;
  logoUrl?: string;
  websiteUrl?: string;
  foundedYear?: number;
  headquartersCity?: string;
  founders?: string[];
  foundersData?: Array<{
    name: string;
    role?: string;
    bio?: string;
    avatar?: string;
    linkedin?: string;
    twitter?: string;
    website?: string;
  }>;
  employeeCount?: number;
  linkedinUrl?: string;
  twitterUrl?: string;
  stage?: string;
  tagline?: string;
  category?: string;
  fundingRounds?: Array<{
    roundType: string;
    amountUsd?: number;
    announcedAt?: string;
    leadInvestors?: string[];
  }>;
}

export interface ToolData {
  name: string;
  slug: string;
  tagline: string;
  description: string;
  websiteUrl: string;
  logoUrl?: string;
  pricingModel: string;
  startingPrice?: number;
  avgRating?: number | null;
  reviewCount?: number;
  category?: string;
  categoryName?: string;
  hasApi?: boolean;
  hasMobileApp?: boolean;
  headquartersCountry?: string;
  headquartersCity?: string;
  founderNames?: string[];
  useCases?: Array<{ id: string; text: string }>;
}

export interface FAQ {
  question: string;
  answer: string;
}

/**
 * Format USD cents to human-readable string
 * @param cents - Amount in cents
 * @returns Formatted string like "$41M" or null if 0
 */
export function formatUsd(cents: number | null): string | null {
  if (!cents || Number(cents) === 0) return null;
  const dollars = Number(cents) / 100;
  if (dollars >= 1e9) return `$${(dollars / 1e9).toFixed(1)}B`;
  if (dollars >= 1e6) return `$${(dollars / 1e6).toFixed(0)}M`;
  return `$${(dollars / 1e3).toFixed(0)}K`;
}

/**
 * Get contextual description for Indian cities
 * @param city - City name
 * @returns Contextual description
 */
export function getCityContext(city: string): string {
  const contexts: Record<string, string> = {
    'Bengaluru': 'known as India\'s Silicon Valley and a major hub for AI startups',
    'Bangalore': 'known as India\'s Silicon Valley and a major hub for AI startups',
    'Mumbai': 'India\'s financial capital with a growing AI ecosystem',
    'Delhi': 'the national capital with strong government and enterprise AI adoption',
    'New Delhi': 'the national capital with strong government and enterprise AI adoption',
    'Hyderabad': 'a major tech hub with significant AI research and development',
    'Pune': 'an emerging AI and tech center with strong academic institutions',
    'Chennai': 'a key technology hub with expertise in AI and automotive tech',
    'Gurugram': 'a major corporate hub with thriving AI and enterprise tech sector',
    'Gurgaon': 'a major corporate hub with thriving AI and enterprise tech sector',
    'Noida': 'a growing tech hub in the National Capital Region',
    'Kolkata': 'an emerging tech center with strong academic and research institutions',
    'Ahmedabad': 'a growing startup ecosystem with focus on AI innovation',
  };
  return contexts[city] || 'a growing hub for AI innovation in India';
}

/**
 * Generate startup-specific FAQs with real data injection
 * @param startup - Startup data
 * @param totalRaised - Total funding raised in cents
 * @returns Array of FAQ objects
 */
export function generateStartupFAQs(startup: StartupData, totalRaised: number): FAQ[] {
  const faqs: FAQ[] = [];

  // Q1: What does X do? (use actual description)
  if (startup.description) {
    faqs.push({
      question: `What does ${startup.name} do?`,
      answer: startup.description.slice(0, 500) // Limit to 500 chars for FAQ
    });
  }

  // Q2: IndiaAI eligibility (inject specific data)
  const eligibilityAnswer = `${startup.name}${startup.foundedYear ? `, founded in ${startup.foundedYear}` : ''}${startup.headquartersCity ? ` and based in ${startup.headquartersCity}` : ''}, is an AI startup${startup.stage ? ` in the ${startup.stage.replace(/_/g, ' ').toLowerCase()} stage` : ''}${startup.tagline ? ` working on ${startup.tagline.toLowerCase()}` : ''}. ` +
    `Indian AI startups${startup.category ? ` with a focus on ${startup.category.toLowerCase()}` : ''} may be eligible for government funding through the India AI Mission, National AI Portal, and state-level schemes. ` +
    `Eligibility criteria typically include: (1) Incorporation in India, (2) AI/ML technology focus, (3) Alignment with national AI priorities, (4) Team with relevant expertise. ` +
    `${startup.name}'s work${startup.tagline ? ` in ${startup.tagline.toLowerCase()}` : ''}${startup.headquartersCity ? ` and presence in ${startup.headquartersCity}` : ''} positions it well for consideration. ` +
    `Visit the National AI Portal (indiaai.gov.in) or contact your local startup cell for specific eligibility verification.`;
  
  faqs.push({
    question: `Is ${startup.name} eligible for India AI Mission funding?`,
    answer: eligibilityAnswer
  });

  // Q3: Location (specific city data)
  if (startup.headquartersCity) {
    const cityContext = getCityContext(startup.headquartersCity);
    faqs.push({
      question: `Where is ${startup.name} located?`,
      answer: `${startup.name} is headquartered in ${startup.headquartersCity}, India${startup.foundedYear ? `, where it was founded in ${startup.foundedYear}` : ''}. ${startup.headquartersCity} is ${cityContext}.`
    });
  }

  // Q4: Founding (specific year + founders)
  if (startup.foundedYear) {
    const founderText = startup.founders && startup.founders.length > 0 
      ? ` by ${startup.founders.join(', ')}`
      : '';
    const growthText = startup.employeeCount 
      ? ` Since then, it has grown to ${startup.employeeCount}+ employees`
      : '';
    faqs.push({
      question: `When was ${startup.name} founded?`,
      answer: `${startup.name} was founded in ${startup.foundedYear}${founderText}.${growthText}${startup.tagline ? ` and has been working on ${startup.tagline.toLowerCase()}` : ''}.`
    });
  }

  // Q5: Funding (specific amounts + rounds)
  if (totalRaised > 0 && startup.fundingRounds && startup.fundingRounds.length > 0) {
    const latestRound = startup.fundingRounds[0];
    const roundDetails = latestRound 
      ? `, with the most recent ${latestRound.roundType}${latestRound.leadInvestors && latestRound.leadInvestors.length > 0 ? ` round led by ${latestRound.leadInvestors[0]}` : ' round'}`
      : '';
    
    faqs.push({
      question: `How much funding has ${startup.name} raised?`,
      answer: `${startup.name} has raised a total of ${formatUsd(totalRaised)} across ${startup.fundingRounds.length} funding round${startup.fundingRounds.length > 1 ? 's' : ''}${roundDetails}.${startup.tagline ? ` This funding supports their work in ${startup.tagline.toLowerCase()}.` : ''}`
    });
  }

  // Q6: Founders (specific names + roles)
  if (startup.foundersData && startup.foundersData.length > 0) {
    const founderDetails = startup.foundersData
      .map((f) => `${f.name}${f.role ? ` (${f.role})` : ''}`)
      .join(', ');
    
    faqs.push({
      question: `Who founded ${startup.name}?`,
      answer: `${startup.name} was founded by ${founderDetails}. The founding team brings expertise in ${startup.category || 'AI technology'}${startup.employeeCount ? ` and has built ${startup.name} into a team of ${startup.employeeCount}+ people` : ''}.`
    });
  } else if (startup.founders && startup.founders.length > 0) {
    faqs.push({
      question: `Who founded ${startup.name}?`,
      answer: `${startup.name} was founded by ${startup.founders.join(', ')}.${startup.employeeCount ? ` The company has grown to ${startup.employeeCount}+ employees.` : ''}`
    });
  }

  // Q7: Team size (specific number + growth)
  if (startup.employeeCount) {
    const growthContext = startup.foundedYear 
      ? ` Since its founding in ${startup.foundedYear}, the company has grown significantly`
      : '';
    
    faqs.push({
      question: `How many employees does ${startup.name} have?`,
      answer: `${startup.name} currently has ${startup.employeeCount}+ employees.${growthContext}${startup.tagline ? `, reflecting the demand for their ${startup.tagline.toLowerCase()}` : ''}.`
    });
  }

  // Q8: Hiring (specific to stage + location)
  const hiringContext = startup.stage === 'SEED' || startup.stage === 'SERIES_A'
    ? `As a ${startup.stage.replace(/_/g, ' ').toLowerCase()} stage company, ${startup.name} is likely actively hiring`
    : `${startup.name} may have open positions`;
  
  faqs.push({
    question: `Is ${startup.name} hiring?`,
    answer: `${hiringContext} for roles in ${startup.category || 'AI/ML'}, engineering, and product. Check their careers page${startup.websiteUrl ? ` at ${startup.websiteUrl}` : ''} or LinkedIn for current openings${startup.headquartersCity ? ` in ${startup.headquartersCity}` : ''}.`
  });

  return faqs;
}

/**
 * The FAQ on a tool page (also sent to search engines as FAQ data). Plain sentences built only from facts the
 * page has; nothing a reader could catch out, such as a review count that isn't on the page.
 */
export function generateToolFAQs(tool: ToolData): FAQ[] {
  const faqs: FAQ[] = [];
  const name = tool.name;
  const free = tool.pricingModel === 'FREE' || tool.pricingModel === 'OPEN_SOURCE';

  // Q1: What is X? The description, cut at a sentence (or word) boundary.
  if (tool.description) {
    faqs.push({ question: `What is ${name}?`, answer: trimToSentence(tool.description, 500) });
  }

  // Q2: Pricing. Only what we know.
  const pricingLabels: Record<string, string> = {
    FREE: 'free to use',
    FREEMIUM: 'free to start, with paid plans for more features',
    PAID: 'a paid tool',
    OPEN_SOURCE: 'open source and free to use',
    ENTERPRISE: 'sold to businesses on custom plans',
    SUBSCRIPTION: 'sold as a subscription',
  };
  const pricingText = pricingLabels[tool.pricingModel];
  if (pricingText) {
    const priceDetail = tool.startingPrice && !free
      ? `, with plans from $${(tool.startingPrice / 100).toFixed(tool.startingPrice % 100 === 0 ? 0 : 2)} a month`
      : '';
    faqs.push({
      question: `How much does ${name} cost?`,
      answer: `${name} is ${pricingText}${priceDetail}.${free ? '' : ` Prices can change, so check the ${name} website for current plans.`}`,
    });
  }

  // Q3: Use cases (if available)
  if (tool.useCases && tool.useCases.length > 0) {
    const items = tool.useCases.slice(0, 3).map((uc) => uc.text.replace(/^[•*-]\s*/, '').replace(/\.$/, ''));
    faqs.push({
      question: `What can I use ${name} for?`,
      answer: `People use ${name} for ${joinList(items)}${tool.useCases.length > 3 ? ', among other things' : ''}.`,
    });
  }

  // Q4: API availability
  if (tool.hasApi) {
    faqs.push({
      question: `Does ${name} have an API?`,
      answer: `Yes. ${name} has an API, so developers can use it inside their own apps. Its documentation covers access and usage limits.`,
    });
  }

  // Q5: Mobile app
  if (tool.hasMobileApp) {
    faqs.push({ question: `Is ${name} available on mobile?`, answer: `Yes. ${name} has a mobile app.` });
  }

  // Q6: Reviews. Only from published user reviews (the caller passes their count and average), never a stored number.
  if (tool.reviewCount && tool.reviewCount > 0 && tool.avgRating && tool.avgRating > 0) {
    faqs.push({
      question: `What do users think of ${name}?`,
      answer: `${name} has an average rating of ${Number(tool.avgRating).toFixed(1)} out of 5 from ${tool.reviewCount} user review${tool.reviewCount === 1 ? '' : 's'} on Udyaibase. You can read them on this page.`,
    });
  }

  // Q7: Who makes it
  if (tool.founderNames && tool.founderNames.length > 0) {
    const place = [tool.headquartersCity, tool.headquartersCountry].filter(Boolean).join(', ');
    faqs.push({
      question: `Who created ${name}?`,
      answer: `${name} was founded by ${joinList(tool.founderNames)}${place ? ` and is based in ${place}` : ''}.`,
    });
  }

  // Q8: Getting started, matched to how the tool is sold.
  faqs.push({
    question: `How do I get started with ${name}?`,
    answer: tool.pricingModel === 'OPEN_SOURCE'
      ? `${name} is open source. Visit the ${name} website for the code and setup guide.`
      : tool.pricingModel === 'FREE' || tool.pricingModel === 'FREEMIUM'
        ? `Sign up on the ${name} website. You can start on the free plan.`
        : `Visit the ${name} website to sign up or ask for a demo.`,
  });

  return faqs;
}

/** "a", "a and b", "a, b and c". */
function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] || '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Cut text to at most `max` characters: at a sentence end if one fits, otherwise at a word, with an ellipsis. */
export function trimToSentence(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (lastStop > max * 0.5) return cut.slice(0, lastStop + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).replace(/[,;:-]+$/, '')}…`;
}

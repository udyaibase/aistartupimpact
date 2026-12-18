// The startup sectors, for when the live list cannot be read. The real list is the "StartupSector" table; this copy
// is kept in step with packages/database/startup-sectors.json by a test.

export const STARTUP_CATEGORIES = [
  { value: 'Healthcare & Life Sciences', description: 'Care, medicine and biology' },
  { value: 'Financial Services', description: 'Money, banking, insurance and markets' },
  { value: 'Education', description: 'Teaching, learning and skills' },
  { value: 'Retail & E-commerce', description: 'Selling goods to consumers and businesses' },
  { value: 'Agriculture & Food', description: 'Farming, food production and food service' },
  { value: 'Manufacturing & Industrial', description: 'Factories, plants and industrial assets' },
  { value: 'Logistics & Supply Chain', description: 'Moving and storing goods' },
  { value: 'Mobility & Automotive', description: 'Vehicles and how people move' },
  { value: 'Energy & Climate', description: 'Power, resources and the environment' },
  { value: 'Real Estate & Construction', description: 'Buildings, land and infrastructure' },
  { value: 'Media & Entertainment', description: 'Content, games and audiences' },
  { value: 'Travel & Hospitality', description: 'Trips, stays and experiences' },
  { value: 'Telecom', description: 'Networks and connectivity' },
  { value: 'Aerospace & Space', description: 'Aircraft, satellites and space' },
  { value: 'Government & Defense', description: 'Public services, security and defense' },
  { value: 'Marketing & Sales', description: 'Reaching and winning customers' },
  { value: 'Customer Support', description: 'Serving customers after the sale' },
  { value: 'HR & Workforce', description: 'Hiring and managing people' },
  { value: 'Legal & Compliance', description: 'Law, contracts and regulation' },
  { value: 'Security', description: 'Protecting systems, data and identities' },
  { value: 'Enterprise Software', description: 'Software that runs a business, across industries' },
  { value: 'Developer & Data Tools', description: 'Tools for people who build software and work with data' },
  { value: 'AI Infrastructure & Models', description: 'The building blocks of AI itself' },
  { value: 'Robotics & Hardware', description: 'Machines and devices that act in the physical world' },
  { value: 'AI Services & Consulting', description: 'Companies that build AI for clients or advise them, and sell work rather than a product' },
  { value: 'Consumer', description: 'Products people use in daily life' },
] as const;

export const USE_CASES = [
  'Natural Language Processing',
  'Computer Vision',
  'Predictive Analytics',
  'Automation',
  'Chatbots & Conversational AI',
  'Recommendation Systems',
  'Fraud Detection',
  'Document Processing',
  'Speech Recognition',
  'Image Generation',
  'Code Generation',
  'Data Analysis',
  'Customer Support',
  'Sales Automation',
  'Marketing Automation',
  'Healthcare Diagnostics',
  'Financial Analysis',
  'Supply Chain Optimization',
  'Cybersecurity',
  'Content Creation',
] as const;

// Helper function to get category from text (improved algorithm)
export function detectCategory(text: string): string | null {
  const normalized = text.toLowerCase();

  const patterns = [
    { category: 'AI Infrastructure & Models', keywords: ['llm', 'language model', 'mlops', 'inference', 'vector database', 'gpu', 'model training', 'data labeling', 'fine-tuning'] },
    { category: 'Enterprise Software', keywords: ['enterprise', 'b2b', 'workflow', 'productivity', 'collaboration', 'saas', 'crm', 'erp'] },
    { category: 'Developer & Data Tools', keywords: ['devtools', 'developer', 'coding', 'ide', 'ci/cd', 'testing', 'api', 'monitoring', 'github'] },
    { category: 'Financial Services', keywords: ['fintech', 'finance', 'banking', 'payment', 'lending', 'credit', 'investment', 'trading', 'neobank'] },
    { category: 'Healthcare & Life Sciences', keywords: ['health', 'medical', 'diagnostic', 'healthcare', 'patient', 'clinical', 'hospital', 'biotech', 'genomics'] },
    { category: 'Education', keywords: ['education', 'edtech', 'learning', 'student', 'teaching', 'course', 'training', 'tutor'] },
    { category: 'Security', keywords: ['security', 'cybersecurity', 'threat', 'identity', 'encryption', 'firewall', 'vulnerability', 'soc'] },
    { category: 'Marketing & Sales', keywords: ['marketing', 'adtech', 'seo', 'advertising', 'attribution', 'social media', 'influencer', 'programmatic'] },
    { category: 'Retail & E-commerce', keywords: ['ecommerce', 'e-commerce', 'retail', 'marketplace', 'd2c', 'inventory', 'pos', 'shopify'] },
    { category: 'Agriculture & Food', keywords: ['agri', 'farming', 'crop', 'agriculture', 'livestock', 'soil', 'precision farming'] },
    { category: 'Energy & Climate', keywords: ['clean', 'energy', 'solar', 'renewable', 'ev', 'battery', 'carbon', 'sustainability', 'climate'] },
    { category: 'Robotics & Hardware', keywords: ['robot', 'robotics', 'automation', 'autonomous', 'drone', 'warehouse', 'cobot', 'rpa'] },
    { category: 'Robotics & Hardware', keywords: ['semiconductor', 'quantum', 'iot', 'hardware', 'sensor', 'wearable', '3d printing', 'edge computing'] },
    { category: 'Logistics & Supply Chain', keywords: ['logistics', 'supply chain', 'freight', 'delivery', 'warehouse', 'fleet', 'shipping'] },
    { category: 'Agriculture & Food', keywords: ['food', 'restaurant', 'cloud kitchen', 'food delivery', 'recipe', 'nutrition'] },
    { category: 'Developer & Data Tools', keywords: ['data analytics', 'business intelligence', 'data science', 'visualization', 'insights', 'etl', 'data lake'] },
    { category: 'Financial Services', keywords: ['blockchain', 'web3', 'defi', 'nft', 'crypto', 'token', 'smart contract', 'dao'] },
    { category: 'Consumer', keywords: ['consumer', 'social', 'messaging', 'dating', 'community', 'lifestyle'] },
    { category: 'Aerospace & Space', keywords: ['space', 'satellite', 'launch', 'orbital', 'earth observation'] },
    { category: 'Government & Defense', keywords: ['defense', 'government', 'civic', 'public safety', 'military'] },
    { category: 'Mobility & Automotive', keywords: ['mobility', 'ride', 'ev', 'autonomous vehicle', 'micro-mobility', 'traffic'] },
    { category: 'Media & Entertainment', keywords: ['media', 'streaming', 'gaming', 'music', 'creator', 'publishing', 'podcast'] },
  ];

  const scores: { [key: string]: number } = {};

  for (const pattern of patterns) {
    let score = 0;
    for (const keyword of pattern.keywords) {
      if (normalized.includes(keyword)) {
        score += keyword.split(' ').length;
      }
    }
    if (score > 0) {
      scores[pattern.category] = Math.max(score, scores[pattern.category] ?? 0);
    }
  }

  if (Object.keys(scores).length === 0) return null;

  const sortedCategories = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return sortedCategories[0][0];
}

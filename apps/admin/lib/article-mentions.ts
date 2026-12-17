/**
 * Article @-tags (startups, AI tools and founders). The code lives in the shared database package so the staff
 * editor here and the founder story editor in the website save tags the same way.
 */
export {
  extractMentions, resolveMentions, syncArticleMentions, mentionPaths, notifyTaggedFounders, type ArticleMentions,
} from '@udyaibase/database/article-mentions';

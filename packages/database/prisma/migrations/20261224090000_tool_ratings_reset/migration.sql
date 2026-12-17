-- Tool scores and review counts start from zero. The numbers on tools our team added were placeholders, not
-- real reviews. From here a tool's review count is its approved user reviews, and its score comes from them.
-- No review is deleted; only the two stored numbers on each tool change.
UPDATE "AiTool" t
SET "avgRating" = COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM "ToolReview" r WHERE r."toolId" = t.id AND r.status = 'APPROVED'), 0),
    "reviewCount" = (SELECT COUNT(*) FROM "ToolReview" r WHERE r."toolId" = t.id AND r.status = 'APPROVED');

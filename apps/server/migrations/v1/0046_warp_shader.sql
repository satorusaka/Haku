-- The Waves shader background is replaced by Warp. Drafts and display settings switch over; published revisions keep
-- waves, which the contracts read as warp.

UPDATE haku_v1.display_drafts
  SET document = replace(document::text, '"preset": "waves"', '"preset": "warp"')::jsonb
  WHERE document::text LIKE '%"preset": "waves"%';

UPDATE haku_v1.display_settings
  SET settings = replace(settings::text, '"preset": "waves"', '"preset": "warp"')::jsonb, version = version + 1
  WHERE settings::text LIKE '%"preset": "waves"%';

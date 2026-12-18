-- Background image renditions (HAK-126) go up to 3840 px, and the largest one is the image's own width when that falls
-- between the standard widths, so a rendition's width is its real width rather than one of four slots.
ALTER TABLE haku_v1.background_image_renditions DROP CONSTRAINT background_image_renditions_width_check;
ALTER TABLE haku_v1.background_image_renditions ADD CONSTRAINT background_image_renditions_width_check CHECK (width BETWEEN 1 AND 3840);

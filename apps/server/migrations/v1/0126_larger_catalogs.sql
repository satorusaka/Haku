-- HAK-561: a connection lists up to 10,000 resources.
ALTER TABLE haku_v1.resources
  DROP CONSTRAINT resources_catalog_order_check,
  ADD CONSTRAINT resources_catalog_order_check CHECK (catalog_order BETWEEN 0 AND 9999);

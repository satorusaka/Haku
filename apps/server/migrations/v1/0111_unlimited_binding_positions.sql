-- Multi-resource inputs have no limit since household defaults (HAK-473): a calendar input that follows the household
-- binds every calendar in its list. 0084 capped a binding's place in the list at 7, so a household with more than eight
-- calendars could not publish.
ALTER TABLE haku_v1.display_revision_bindings DROP CONSTRAINT display_revision_bindings_position_check;
ALTER TABLE haku_v1.display_revision_bindings ADD CONSTRAINT display_revision_bindings_position_check CHECK (position >= 0);

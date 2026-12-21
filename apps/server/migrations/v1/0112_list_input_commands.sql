-- List inputs (HAK-482): a command from a control in a list input's entry acts on that entry's binding, at its place in
-- the input's list. 0084 held every command to position 0, the one binding of a single-resource input.
ALTER TABLE haku_v1.runtime_commands DROP CONSTRAINT runtime_commands_position_check;
ALTER TABLE haku_v1.runtime_commands ADD CONSTRAINT runtime_commands_position_check CHECK (position >= 0);

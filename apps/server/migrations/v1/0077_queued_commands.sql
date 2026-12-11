-- Commands queue per device instead of being refused (ADR-033 amendment, lights and groups: rate limiting).
-- A device still runs one command at a time. While it does, one more command per action (per member, for a group's
-- setMemberPower) may wait; a newer one for the same action replaces it, so the latest value lands and the rest are canceled.
DROP INDEX haku_v1.one_pending_command_per_resource;
CREATE UNIQUE INDEX one_dispatching_command_per_resource ON haku_v1.runtime_commands (resource_id)
  WHERE status = 'dispatching';
CREATE UNIQUE INDEX one_queued_command_per_action ON haku_v1.runtime_commands (resource_id, action, (coalesce(args ->> 'member', '')))
  WHERE status = 'accepted';

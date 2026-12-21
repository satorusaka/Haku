-- HAK-514: unattended extension updates take patch releases only, so a feature (minor) release waits for the Owner.
ALTER TABLE haku_v1.extensions DROP CONSTRAINT extensions_candidate_waiting_check;
ALTER TABLE haku_v1.extensions ADD CONSTRAINT extensions_candidate_waiting_check
  CHECK (candidate_waiting IN ('major', 'minor', 'permissions', 'settings', 'releaseChanged', 'releaseRemoved', 'refused'));

-- An extension release can ship its own icon (HAK-592). The server keeps the copy it drew, never the publisher's file.
ALTER TABLE haku_v1.extension_releases ADD COLUMN icon bytea CHECK (octet_length(icon) BETWEEN 1 AND 262144);

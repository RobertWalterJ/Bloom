-- An unclaimed server can be claimed for one hour after this runs (first setup). A server that is already claimed is not affected.
-- To reopen the window later, see README.md, "Resetting the claim".
INSERT OR REPLACE INTO meta (k, v) VALUES ('claim_until', CAST((CAST(strftime('%s', 'now') AS INTEGER) + 3600) * 1000 AS TEXT));

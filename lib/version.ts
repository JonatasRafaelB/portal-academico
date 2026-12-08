// Single source of truth for the application version.
//
// The version lives in `package.json` (the npm package version). This module reads
// it so the UI and the upgrade flow always display the same number. On every
// major upgrade you bump the `version` field in `package.json`; this stays in sync
// automatically. The uploaded project zip carries its own `package.json`, so the
// upgrade flow reads the *new* version straight from the zip rather than from here.
import packageJson from "../package.json";

export const APP_VERSION: string = packageJson.version;

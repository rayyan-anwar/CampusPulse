const configuredBase = process.env.CAMPUSPULSE_BASE_URL || "https://campuspulse-rayyan-c818.vercel.app";
const base = configuredBase.endsWith("/") ? configuredBase.slice(0, -1) : configuredBase;

const checks = [
  {
    path: "/",
    validate: async (response, body) => {
      for (const text of ["CampusPulse College", "Sign in securely", "Student"]) {
        if (!body.includes(text)) throw new Error(`Homepage is missing expected content: ${text}`);
      }
    },
  },
  {
    path: "/manifest.webmanifest",
    validate: async (response, body) => {
      const manifest = JSON.parse(body);
      if (!manifest.name?.includes("CampusPulse")) throw new Error("PWA manifest name is missing.");
      if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) throw new Error("PWA manifest icons are missing.");
    },
  },
  {
    path: "/campuspulse-icon.svg",
    validate: async (response, body) => {
      if (!body.includes("<svg")) throw new Error("CampusPulse SVG icon is invalid.");
    },
  },
  {
    path: "/campuspulse-mark.svg",
    validate: async (response, body) => {
      if (!body.includes("<svg")) throw new Error("CampusPulse brand mark is invalid.");
    },
  },
];

let failed = 0;
for (const check of checks) {
  try {
    const response = await fetch(`${base}${check.path}`, { headers: { "cache-control": "no-cache" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    await check.validate(response, body);
    console.log(`PASS ${check.path} (${response.status})`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${check.path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failed > 0) process.exitCode = 1;
else console.log(`CampusPulse production smoke checks passed: ${checks.length}/${checks.length}`);

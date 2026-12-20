import { defineManifest } from '@crxjs/vite-plugin';

const isFirefox = process.env.BUILD_TARGET === 'firefox';

const baseManifest = {
  manifest_version: 3,
  name: 'Goodman',
  description: 'Automatically detect, summarize, and track Terms & Conditions changes',
  version: '1.0.0',
  permissions: ['activeTab', 'storage', 'scripting', 'alarms', 'contextMenus'],
  host_permissions: ['<all_urls>'],
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: true,
    },
  ],
  action: {
    default_popup: 'src/popup/index.html',
    default_icon: {
      '16': 'icons/goodman-16.png',
      '48': 'icons/goodman-48.png',
      '128': 'icons/goodman-128.png',
    },
  },
  commands: {
    'review-agreement': {
      suggested_key: { default: 'Alt+Shift+G' },
      description: 'Review this page with Goodman',
    },
  },
  icons: {
    '16': 'icons/goodman-16.png',
    '48': 'icons/goodman-48.png',
    '128': 'icons/goodman-128.png',
  },
  default_locale: 'en',
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
  web_accessible_resources: [
    {
      matches: ['<all_urls>'],
      resources: ['icons/saul.png', 'assets/pdf.worker*.mjs'],
    },
  ],
};

function getChromeManifest() {
  return {
    ...baseManifest,
    permissions: [...baseManifest.permissions, 'sidePanel', 'offscreen'], // offscreen: DOM parsing for opt-in terms monitoring
    side_panel: {
      default_path: 'src/popup/index.html#panel',
    },
    background: {
      service_worker: 'src/background/index.ts',
      type: 'module',
    },
  };
}

function getFirefoxManifest() {
  return {
    ...baseManifest,
    background: {
      scripts: ['src/background/index.ts'],
    },
    browser_specific_settings: {
      gecko: {
        id: 'goodman@extension',
        strict_min_version: '128.0',
        data_collection_permissions: {
          required: ['websiteContent'],
          optional: [],
        },
      },
    },
  };
}

export default defineManifest(isFirefox ? getFirefoxManifest() : getChromeManifest());
export { getChromeManifest, getFirefoxManifest };

import {
  appendChildren,
  createButton,
  createElement,
  createEmptyMessage,
  createInput,
  createSectionHeading,
} from '@popup/ui';
import {
  getDomainPreferences,
  getStorage,
  setDomainPreferences,
  setStorage,
} from '@shared/storage';
import {
  DEFAULT_DOMAIN_PREFERENCES,
  WATCH_CLAUSE_OPTIONS,
  type DomainPreferences,
  type NotificationThreshold,
  type WatchClauseId,
} from '@shared/domain-preferences';
import { getAllTrackedDomains, getTextRetention } from '@versioning/schema';
import { sendToBackground } from '@shared/messaging';

export async function renderDomainSettings(container: HTMLElement): Promise<void> {
  container.textContent = '';
  container.appendChild(
    createSectionHeading(
      'Domain blocklist',
      'Domains listed here are skipped during automatic T&C detection.'
    )
  );

  const blacklistResult = await getStorage('domainBlacklist');
  const blacklist = blacklistResult.ok ? blacklistResult.data : [];

  const addRow = createElement('div', 'tc-domain-add-row');
  const input = createInput('text', 'e.g. mail.google.com', '');
  input.setAttribute('aria-label', 'Domain to block');
  input.style.flex = '1 1 180px';
  const addButton = createButton('Add', 'primary', () => {
    const domain = input.value.trim().toLowerCase();
    if (!domain || blacklist.includes(domain)) return;
    void addDomain(domain, container).catch((e) => console.warn('[Goodman] add domain failed:', e));
  });
  addButton.setAttribute('aria-label', 'Add domain to blocklist');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addButton.click();
  });
  appendChildren(addRow, input, addButton);
  container.appendChild(addRow);

  if (blacklist.length === 0) {
    container.appendChild(createEmptyMessage('No blocked domains.'));
  } else {
    for (const domain of blacklist) {
      const row = createElement('div', 'tc-domain-row');
      const label = createElement('div', 'tc-domain-label');
      appendChildren(label, createElement('div', 'tc-domain-name', domain));
      const removeButton = createButton('Remove', 'secondary', () => {
        void removeDomain(domain, container).catch((e) =>
          console.warn('[Goodman] remove domain failed:', e)
        );
      });
      removeButton.setAttribute('aria-label', `Remove ${domain} from blocklist`);
      appendChildren(row, label, removeButton);
      container.appendChild(row);
    }
  }

  await renderDomainPreferences(container);
}

async function addDomain(domain: string, container: HTMLElement): Promise<void> {
  const result = await getStorage('domainBlacklist');
  const list = result.ok ? [...result.data] : [];
  if (!list.includes(domain)) list.push(domain);
  await setStorage('domainBlacklist', list);
  await renderDomainSettings(container);
}

async function removeDomain(domain: string, container: HTMLElement): Promise<void> {
  const result = await getStorage('domainBlacklist');
  const list = result.ok ? result.data.filter((d) => d !== domain) : [];
  await setStorage('domainBlacklist', list);
  await renderDomainSettings(container);
}

async function renderDomainPreferences(container: HTMLElement): Promise<void> {
  container.appendChild(
    createSectionHeading(
      'Per-domain preferences',
      'Override clause watches, notification thresholds, summary language, and ignored summary patterns.'
    )
  );

  const domains = await getAllTrackedDomains();
  if (domains.length === 0) {
    container.appendChild(createEmptyMessage('No tracked domains yet.'));
    return;
  }

  for (const domain of domains) {
    container.appendChild(await createDomainPreferenceRow(domain));
  }
}

async function createDomainPreferenceRow(domain: string): Promise<HTMLElement> {
  const preferences = await getDomainPreferences(domain);
  const row = createElement('div', 'tc-domain-row tc-domain-preference-row');
  const body = createElement('div', 'tc-domain-label');
  appendChildren(
    body,
    createElement('div', 'tc-domain-name', domain),
    createAnalysisModeField(domain, preferences),
    createThresholdField(domain, preferences),
    createClauseWatchField(domain, preferences),
    createLanguageField(domain, preferences),
    createIgnorePatternsField(domain, preferences),
    await createTextRetentionField(domain),
    await createTermsMonitorField(domain)
  );
  row.appendChild(body);
  return row;
}

async function createTermsMonitorField(domain: string): Promise<HTMLElement> {
  const field = createElement('div', 'tc-field');
  const label = createElement('label', 'tc-clause-option tc-retention-option');
  const check = createElement('input') as HTMLInputElement;
  check.type = 'checkbox';
  const monitors = await getStorage('termsMonitors');
  check.checked = monitors.ok && domain in monitors.data;
  check.setAttribute('aria-label', `${domain} check for terms changes in the background`);
  const copy = createElement('span', '', 'Check this site\'s terms for changes in the background');
  const help = createElement(
    'p',
    'tc-option-copy',
    'Off by default. Every few days Goodman downloads the last analyzed agreement page and compares a fingerprint of its text. Nothing is sent to your provider until you choose to re-analyze.'
  );
  const status = createElement('p', 'tc-option-copy');
  status.setAttribute('role', 'status');
  check.addEventListener('change', () => {
    const enabled = check.checked;
    check.disabled = true;
    status.textContent = 'Saving…';
    void sendToBackground({ type: 'SET_TERMS_MONITOR', payload: { domain, enabled } })
      .then((response) => {
        const result = response as { ok?: boolean; error?: string } | undefined;
        if (!result || result.ok !== true) throw new Error(result?.error ?? 'Could not save');
        status.textContent = enabled
          ? 'Monitoring on. You will see a change badge if the text changes.'
          : 'Monitoring off.';
      })
      .catch((error: unknown) => {
        check.checked = !enabled;
        status.textContent =
          error instanceof Error && error.message !== 'Could not save'
            ? error.message
            : 'Could not save this preference. Try again.';
      })
      .finally(() => {
        check.disabled = false;
      });
  });
  appendChildren(label, check, copy);
  appendChildren(field, label, help, status);
  return field;
}

async function createTextRetentionField(domain: string): Promise<HTMLElement> {
  const field = createElement('div', 'tc-field');
  const label = createElement('label', 'tc-clause-option tc-retention-option');
  const check = createElement('input') as HTMLInputElement;
  check.type = 'checkbox';
  check.checked = await getTextRetention(domain);
  check.setAttribute('aria-label', `${domain} save agreement text on this device`);
  const copy = createElement('span', '', 'Save agreement text on this device for text comparisons');
  const help = createElement(
    'p',
    'tc-option-copy',
    'Off by default. Saves text from future analyses on this device only. Turning off deletes saved text; summaries remain. Older text may be removed to stay within storage limits.'
  );
  const status = createElement('p', 'tc-option-copy');
  status.setAttribute('role', 'status');
  check.addEventListener('change', () => {
    const enabled = check.checked;
    check.disabled = true;
    status.textContent = 'Saving…';
    void sendToBackground({ type: 'SET_TEXT_RETENTION', payload: { domain, enabled } })
      .then((response) => {
        if (
          !response ||
          typeof response !== 'object' ||
          !('ok' in response) ||
          response.ok !== true
        )
          throw new Error('Could not save text preference');
        status.textContent = enabled
          ? 'Agreement text will be saved from future analyses.'
          : 'Saved agreement text deleted.';
      })
      .catch(() => {
        check.checked = !enabled;
        status.textContent = 'Could not save this preference. Try again.';
      })
      .finally(() => {
        check.disabled = false;
      });
  });
  appendChildren(label, check, copy);
  appendChildren(field, label, help, status);
  return field;
}

function createThresholdField(domain: string, preferences: DomainPreferences): HTMLElement {
  const field = createElement('div', 'tc-field');
  const label = createElement('label', 'tc-field-label', 'Notification threshold');
  const select = createElement('select', 'tc-select') as HTMLSelectElement;
  select.setAttribute('aria-label', `${domain} notification threshold`);
  for (const option of [
    ['any', 'Any meaningful change'],
    ['material', 'Material only'],
    ['red_flag_only', 'Red flags only'],
  ] as Array<[NotificationThreshold, string]>) {
    const item = createElement('option') as HTMLOptionElement;
    item.value = option[0];
    item.textContent = option[1];
    select.appendChild(item);
  }
  select.value = preferences.notificationThreshold;
  select.addEventListener('change', () => {
    void saveDomainPreferencePatch(domain, {
      notificationThreshold: select.value as NotificationThreshold,
    });
  });
  appendChildren(field, label, select);
  return field;
}

function createClauseWatchField(domain: string, preferences: DomainPreferences): HTMLElement {
  const field = createElement('div', 'tc-field');
  appendChildren(field, createElement('div', 'tc-field-label', 'Watch clauses'));
  const grid = createElement('div', 'tc-clause-grid');
  for (const option of WATCH_CLAUSE_OPTIONS) {
    const label = createElement('label', 'tc-clause-option');
    const check = createElement('input') as HTMLInputElement;
    check.type = 'checkbox';
    check.value = option.id;
    check.checked = preferences.watchClauses.includes(option.id);
    check.addEventListener('change', () => {
      const watchClauses = getSelectedWatchClauses(grid);
      void saveDomainPreferencePatch(domain, {
        watchClauses,
      });
    });
    appendChildren(label, check, document.createTextNode(option.label));
    grid.appendChild(label);
  }
  field.appendChild(grid);
  return field;
}

function createLanguageField(domain: string, preferences: DomainPreferences): HTMLElement {
  const field = createElement('div', 'tc-field');
  const input = createInput('text', 'e.g. English, Spanish, Japanese', preferences.summaryLanguage);
  input.setAttribute('aria-label', `${domain} summary language`);
  input.addEventListener('change', () => {
    void saveDomainPreferencePatch(domain, {
      summaryLanguage: input.value.trim(),
    });
  });
  appendChildren(field, createElement('label', 'tc-field-label', 'Summary language'), input);
  return field;
}

function createIgnorePatternsField(domain: string, preferences: DomainPreferences): HTMLElement {
  const field = createElement('div', 'tc-field');
  const input = createInput(
    'text',
    'regex, comma-separated',
    preferences.ignorePatterns.join(', ')
  );
  input.setAttribute('aria-label', `${domain} ignore patterns`);
  input.addEventListener('change', () => {
    void saveDomainPreferencePatch(domain, {
      ignorePatterns: splitIgnorePatterns(input.value),
    });
  });
  appendChildren(field, createElement('label', 'tc-field-label', 'Ignore patterns'), input);
  return field;
}

function getSelectedWatchClauses(container: HTMLElement): WatchClauseId[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked'))
    .map((input) => input.value)
    .filter((value): value is WatchClauseId =>
      WATCH_CLAUSE_OPTIONS.some((option) => option.id === value)
    );
}

function splitIgnorePatterns(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

async function saveDomainPreferencePatch(
  domain: string,
  patch: Partial<DomainPreferences>
): Promise<unknown> {
  const preferences = await getDomainPreferences(domain);
  return setDomainPreferences(domain, {
    ...DEFAULT_DOMAIN_PREFERENCES,
    ...preferences,
    ...patch,
  });
}

function createAnalysisModeField(domain: string, preferences: DomainPreferences): HTMLElement {
  const field = createElement('label', 'tc-field');
  const select = createElement('select', 'tc-select');
  select.setAttribute('aria-label', `${domain} analysis mode`);
  for (const [value, title] of [
    ['inherit', 'Use default mode'],
    ['detect_only', 'Detect only'],
    ['ask', 'Ask before analysis'],
    ['automatic', 'Automatically analyze'],
  ]) {
    const option = createElement('option', '', title);
    option.value = value!;
    select.appendChild(option);
  }
  select.value = preferences.analysisMode ?? 'inherit';
  select.addEventListener('change', () => {
    void saveDomainPreferencePatch(domain, {
      analysisMode: select.value as DomainPreferences['analysisMode'],
    });
  });
  appendChildren(field, createElement('span', 'tc-field-label', 'Analysis mode'), select);
  return field;
}

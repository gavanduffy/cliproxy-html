import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  IconDownload,
  IconRefreshCw,
  IconCheck,
  IconSettings,
  IconCode,
  IconTrash2,
  IconChevronDown,
  IconChevronUp,
} from '@/components/ui/icons';
import {
  useAuthStore,
  useConfigStore,
  useModelsStore,
  useNotificationStore,
} from '@/stores';
import { authFilesApi } from '@/services/api/authFiles';
import { configSyncApi } from '@/services/api/configSync';
import type { SyncToken, AvailableApiKey } from '@/services/api/configSync';
import { copyToClipboard } from '@/utils/clipboard';
import {
  buildAvailableModelsFromProxy,
  generateConfigJson,
} from '@/utils/config-generators/opencode';
import {
  buildOhMyOpenCodeConfig,
  UPSTREAM_AGENT_CHAINS,
  AGENT_ROLE_LABELS,
} from '@/utils/config-generators/oh-my-opencode';
import {
  buildSlimConfig,
  SLIM_AGENTS,
  SLIM_AGENT_ROLES,
} from '@/utils/config-generators/oh-my-opencode-slim';
import {
  getBundledOhMyOpenCodePresets,
} from '@/utils/config-generators/oh-my-opencode-presets';
import type {
  OhMyOpenCodePreset,
  OhMyOpenCodeFullConfig,
} from '@/utils/config-generators/oh-my-opencode-types';
import {
  AVAILABLE_SKILLS,
  AVAILABLE_COMMANDS,
  TMUX_LAYOUTS,
} from '@/utils/config-generators/oh-my-opencode-types';
import type {
  OhMyOpenCodeSlimFullConfig,
} from '@/utils/config-generators/oh-my-opencode-slim-types';
import styles from './OpenCodePage.module.scss';

type ActivePageTab = 'generate' | 'integrate' | 'sync';
type OpenCodeVariant = 'normal' | 'slim';
type IntegrationTool = 'claude' | 'cursor' | 'codex';

export function OpenCodePage() {
  const { t } = useTranslation();
  const { showNotification } = useNotificationStore();
  
  const apiBase = useAuthStore((state) => state.apiBase);
  const config = useConfigStore((state) => state.config);
  const fetchConfig = useConfigStore((state) => state.fetchConfig);
  
  const models = useModelsStore((state) => state.models);
  const fetchModels = useModelsStore((state) => state.fetchModels);

  // UI Tabs
  const [activeTab, setActiveTab] = useState<ActivePageTab>('generate');
  const [variant, setVariant] = useState<OpenCodeVariant>('normal');
  const [integrationTool, setIntegrationTool] = useState<IntegrationTool>('claude');
  const [isAdvancedExpanded, setIsAdvancedExpanded] = useState(false);

  // Sync file status
  const [syncStatus, setSyncStatus] = useState<Record<string, boolean>>({
    'opencode.json': false,
    'oh-my-openagent.json': false,
    'oh-my-opencode-slim.json': false,
  });
  const [syncChecking, setSyncChecking] = useState(false);

  // Normal Variant State
  const [normalPreset, setNormalPreset] = useState('default');
  const [normalOverrides, setNormalOverrides] = useState<OhMyOpenCodeFullConfig>({
    agents: {},
    categories: {},
  });

  // Slim Variant State
  const [slimOverrides, setSlimOverrides] = useState<OhMyOpenCodeSlimFullConfig>({
    preset: 'cliproxyapi',
    agents: {},
    multiplexer: { type: 'auto', layout: 'main-vertical', main_pane_size: 60 },
    fallback: { enabled: true },
  });

  // Integration append inputs
  const [existingConfigInput, setExistingConfigInput] = useState('');
  const [mergedConfigOutput, setMergedConfigOutput] = useState('');

  // Env Export state
  const [envCliApp, setEnvCliApp] = useState<'claude' | 'codex' | 'gemini' | 'openai'>('claude');
  const [envShell, setEnvShell] = useState<'bash' | 'powershell' | 'cmd'>('bash');

  // Sync token state
  const [syncTokens, setSyncTokens] = useState<SyncToken[]>([]);
  const [availableApiKeys, setAvailableApiKeys] = useState<AvailableApiKey[]>([]);
  const [syncTokensLoading, setSyncTokensLoading] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(true);

  // Primary API key
  const primaryApiKey = useMemo(() => {
    if (config?.apiKeys && config.apiKeys.length > 0) {
      return config.apiKeys[0];
    }
    return 'sk-your-proxy-api-key';
  }, [config]);

  // Available models IDs list
  const availableModelIds = useMemo(() => {
    return models.map((m) => m.name);
  }, [models]);

  const cleanModelPrefix = (model: string | undefined): string | undefined => {
    if (!model) return undefined;
    return model.startsWith('cliproxyapi/') ? model.slice(12) : model;
  };

  // Load existing configuration overrides from server if they exist
  const loadExistingConfigs = useCallback(async () => {
    try {
      const fileListRes = await authFilesApi.list();
      const filesOnServer = new Set(fileListRes.files.map((f) => f.name));
      
      if (filesOnServer.has('oh-my-openagent.json')) {
        const text = await authFilesApi.downloadText('oh-my-openagent.json');
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object') {
            const cleaned: OhMyOpenCodeFullConfig = { ...parsed };
            if (cleaned.agents) {
              const cleanedAgents: any = {};
              for (const [k, v] of Object.entries(cleaned.agents)) {
                cleanedAgents[k] = {
                  ...v,
                  model: cleanModelPrefix((v as any).model),
                  fallback_models: (v as any).fallback_models?.map(cleanModelPrefix),
                };
              }
              cleaned.agents = cleanedAgents;
            }
            if (cleaned.categories) {
              const cleanedCategories: any = {};
              for (const [k, v] of Object.entries(cleaned.categories)) {
                cleanedCategories[k] = {
                  ...v,
                  model: cleanModelPrefix((v as any).model),
                  fallback_models: (v as any).fallback_models?.map(cleanModelPrefix),
                };
              }
              cleaned.categories = cleanedCategories;
            }
            setNormalOverrides(cleaned);
          }
        } catch (err) {
          console.warn('Failed to parse oh-my-openagent.json from server', err);
        }
      }
      
      if (filesOnServer.has('oh-my-opencode-slim.json')) {
        const text = await authFilesApi.downloadText('oh-my-opencode-slim.json');
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object') {
            const cleaned: OhMyOpenCodeSlimFullConfig = { ...parsed };
            if (cleaned.agents) {
              const cleanedAgents: any = {};
              for (const [k, v] of Object.entries(cleaned.agents)) {
                cleanedAgents[k] = {
                  ...v,
                  model: cleanModelPrefix((v as any).model),
                };
              }
              cleaned.agents = cleanedAgents;
            }
            setSlimOverrides(cleaned);
          }
        } catch (err) {
          console.warn('Failed to parse oh-my-opencode-slim.json from server', err);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Fetch sync tokens from Next.js server
  const fetchSyncTokens = useCallback(async () => {
    setSyncTokensLoading(true);
    try {
      const data = await configSyncApi.getTokens();
      setSyncTokens(data.tokens || []);
      setAvailableApiKeys(data.apiKeys || []);
    } catch (err) {
      console.warn('Failed to fetch sync tokens', err);
    } finally {
      setSyncTokensLoading(false);
    }
  }, []);

  // Load configuration and models
  useEffect(() => {
    fetchConfig().catch(() => undefined);
    if (apiBase) {
      const storedKey = localStorage.getItem('cliproxy_management_key') || '';
      fetchModels(apiBase, storedKey).catch(() => undefined);
      void loadExistingConfigs();
      void fetchSyncTokens();
    }
  }, [apiBase, fetchConfig, fetchModels, loadExistingConfigs, fetchSyncTokens]);

  // Check which OpenCode config files already exist on the server
  const checkSyncFiles = useCallback(async () => {
    setSyncChecking(true);
    try {
      const fileListRes = await authFilesApi.list();
      const filesOnServer = new Set(fileListRes.files.map((f) => f.name));
      setSyncStatus({
        'opencode.json': filesOnServer.has('opencode.json'),
        'oh-my-openagent.json': filesOnServer.has('oh-my-openagent.json'),
        'oh-my-opencode-slim.json': filesOnServer.has('oh-my-opencode-slim.json'),
      });
    } catch {
      // ignore
    } finally {
      setSyncChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkSyncFiles();
  }, [checkSyncFiles]);

  // Presets load
  const presetsList = useMemo(() => {
    return getBundledOhMyOpenCodePresets();
  }, []);

  useEffect(() => {
    const selected = presetsList.find((p: OhMyOpenCodePreset) => p.name === normalPreset);
    if (selected) {
      setNormalOverrides(JSON.parse(JSON.stringify(selected.config)));
    }
  }, [normalPreset, presetsList]);

  // Generate opencode.json config string dynamically
  const generatedOpenCodeJson = useMemo(() => {
    const proxyModelsList = models.map((m) => ({ id: m.name, owned_by: m.name.split('/')[0] || 'openai' }));
    const resolvedModelsDef = buildAvailableModelsFromProxy(proxyModelsList);
    const plugins = variant === 'normal' 
      ? ['opencode-cliproxyapi-sync@latest', 'oh-my-openagent@latest'] 
      : ['opencode-cliproxyapi-sync@latest', 'oh-my-opencode-slim@latest'];

    return generateConfigJson(primaryApiKey, resolvedModelsDef, apiBase || 'http://localhost:8317', {
      plugins,
      defaultModel: availableModelIds[0] || 'gemini-2.5-flash',
    });
  }, [variant, models, primaryApiKey, apiBase, availableModelIds]);

  // Generate Oh-My-OpenCode config dynamically
  const generatedOhMyOpenCodeJson = useMemo(() => {
    const configObj = buildOhMyOpenCodeConfig(availableModelIds, normalOverrides);
    return JSON.stringify(configObj, null, 2);
  }, [availableModelIds, normalOverrides]);

  // Generate Oh-My-OpenCode Slim config dynamically
  const generatedSlimJson = useMemo(() => {
    const configObj = buildSlimConfig(availableModelIds, slimOverrides);
    return JSON.stringify(configObj, null, 2);
  }, [availableModelIds, slimOverrides]);

  // Active generated config for preview
  const currentPreviewCode = useMemo(() => {
    if (variant === 'normal') {
      return generatedOhMyOpenCodeJson;
    } else {
      return generatedSlimJson;
    }
  }, [variant, generatedOhMyOpenCodeJson, generatedSlimJson]);

  // Copy to clipboard helper
  const handleCopy = async (text: string, label: string) => {
    const success = await copyToClipboard(text);
    if (success) {
      showNotification(`${label} copied to clipboard!`, 'success');
    } else {
      showNotification('Failed to copy', 'error');
    }
  };

  // Download config file helper
  const handleDownload = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification(`Downloaded ${filename} successfully!`, 'success');
  };

  // Remote save helper
  const handleSaveToServer = async () => {
    try {
      showNotification('Saving config files to CLIProxyAPI server...', 'info');
      
      // 1. Always save opencode.json
      await authFilesApi.saveText('opencode.json', generatedOpenCodeJson);

      // 2. Save agent config based on active variant
      if (variant === 'normal') {
        await authFilesApi.saveText('oh-my-openagent.json', generatedOhMyOpenCodeJson);
      } else {
        await authFilesApi.saveText('oh-my-opencode-slim.json', generatedSlimJson);
      }

      showNotification('Configuration files synchronized to server!', 'success');
      void checkSyncFiles();
    } catch (e: any) {
      showNotification(`Failed to save to server: ${e?.message || e}`, 'error');
    }
  };

  // Appending Integration Configuration Handler
  const handleAppendIntegration = () => {
    if (!existingConfigInput.trim()) {
      showNotification('Please paste your existing configuration first.', 'warning');
      return;
    }

    const cleanBaseUrl = apiBase || 'http://localhost:8317';
    let output = '';

    if (integrationTool === 'claude') {
      let parsed: any = {};
      try {
        parsed = JSON.parse(existingConfigInput);
      } catch {
        showNotification('Invalid JSON. Starting fresh instead.', 'warning');
        parsed = {};
      }
      if (!parsed.env) parsed.env = {};
      parsed.env.ANTHROPIC_BASE_URL = `${cleanBaseUrl}/v1`;
      parsed.env.ANTHROPIC_API_KEY = primaryApiKey;
      if (!parsed.model) {
        parsed.model = availableModelIds.find(id => id.includes('claude')) || 'claude-3-5-sonnet';
      }
      output = JSON.stringify(parsed, null, 2);
    } 
    else if (integrationTool === 'cursor') {
      let parsed: any = {};
      try {
        parsed = JSON.parse(existingConfigInput);
      } catch {
        showNotification('Invalid JSON. Starting fresh instead.', 'warning');
        parsed = {};
      }
      parsed['cursor.general.openaiCompatibleKey'] = primaryApiKey;
      parsed['cursor.general.openaiCompatibleBaseUrl'] = `${cleanBaseUrl}/v1`;
      
      const existingModels = parsed['cursor.general.customModels'] || [];
      const newModels = availableModelIds.map(m => `cliproxyapi/${m}`);
      parsed['cursor.general.customModels'] = [...new Set([...existingModels, ...newModels])];
      output = JSON.stringify(parsed, null, 2);
    } 
    else if (integrationTool === 'codex') {
      let lines = existingConfigInput.split('\n');
      
      // Set model provider
      let providerIndex = lines.findIndex(l => l.trim().startsWith('model_provider'));
      if (providerIndex !== -1) {
        lines[providerIndex] = 'model_provider = "cliproxyapi"';
      } else {
        lines.unshift('model_provider = "cliproxyapi"');
      }
      
      // Set model
      let modelIndex = lines.findIndex(l => l.trim().startsWith('model ='));
      const fallbackModel = availableModelIds.find(id => id.includes('gpt') || id.includes('claude') || id.includes('deepseek')) || 'deepseek-v4-pro';
      if (modelIndex !== -1) {
        const currentModel = lines[modelIndex].split('=')[1]?.replace(/['"]/g, '').trim() || '';
        if (!currentModel.startsWith('cliproxyapi/')) {
          lines[modelIndex] = `model = "cliproxyapi/${fallbackModel}"`;
        }
      } else {
        lines.unshift(`model = "cliproxyapi/${fallbackModel}"`);
      }

      // Merge [model_providers.cliproxyapi] block
      const blockHeader = '[model_providers.cliproxyapi]';
      let blockStartIndex = lines.findIndex(l => l.trim() === blockHeader);
      
      const providerBlock = [
        '',
        '[model_providers.cliproxyapi]',
        'name = "CLIProxyAPI"',
        `base_url = "${cleanBaseUrl}/v1"`,
        'env_key = "CLIPROXYAPI_API_KEY"',
        'wire_api = "responses"'
      ];

      if (blockStartIndex !== -1) {
        let blockEndIndex = lines.findIndex((l, i) => i > blockStartIndex && l.trim().startsWith('['));
        if (blockEndIndex === -1) blockEndIndex = lines.length;
        lines.splice(blockStartIndex, blockEndIndex - blockStartIndex, ...providerBlock.slice(1));
      } else {
        lines.push(...providerBlock);
      }
      
      output = lines.join('\n');
    }

    setMergedConfigOutput(output);
    showNotification('Provider configurations appended successfully!', 'success');
  };

  // Sync Token handlers
  const handleGenerateToken = async () => {
    setGeneratingToken(true);
    try {
      const data = await configSyncApi.generateToken();
      setGeneratedToken(data.token);
      showNotification('Sync token generated successfully!', 'success');
      void fetchSyncTokens();
    } catch (err: any) {
      showNotification(`Failed to generate sync token: ${err?.message || err}`, 'error');
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleDeleteToken = async (id: string) => {
    try {
      await configSyncApi.deleteToken(id);
      showNotification('Sync token deleted successfully!', 'success');
      void fetchSyncTokens();
    } catch (err: any) {
      showNotification(`Failed to delete sync token: ${err?.message || err}`, 'error');
    }
  };

  const handleUpdateTokenApiKey = async (tokenId: string, apiKeyId: string) => {
    try {
      await configSyncApi.updateTokenApiKey(tokenId, apiKeyId || null);
      showNotification('Sync API key updated successfully!', 'success');
      void fetchSyncTokens();
    } catch (err: any) {
      showNotification(`Failed to update sync API key: ${err?.message || err}`, 'error');
    }
  };

  // Sync download url
  const getDownloadUrl = (name: string) => {
    return `${apiBase || 'http://localhost:8317'}/v0/management/auth-files/download?name=${encodeURIComponent(name)}`;
  };

  // Helper to dynamically update normal state fields
  const updateNormalOverrideField = (path: string[], value: any) => {
    setNormalOverrides(prev => {
      const updated = { ...prev };
      let current = updated as any;
      for (let i = 0; i < path.length - 1; i++) {
        const k = path[i];
        if (!current[k] || typeof current[k] !== 'object') {
          current[k] = {};
        }
        current[k] = { ...current[k] };
        current = current[k];
      }
      const lastKey = path[path.length - 1];
      if (value === undefined) {
        delete current[lastKey];
      } else {
        current[lastKey] = value;
      }
      return updated;
    });
  };

  // Helper to dynamically update slim state fields
  const updateSlimOverrideField = (path: string[], value: any) => {
    setSlimOverrides(prev => {
      const updated = { ...prev };
      let current = updated as any;
      for (let i = 0; i < path.length - 1; i++) {
        const k = path[i];
        if (!current[k] || typeof current[k] !== 'object') {
          current[k] = {};
        }
        current[k] = { ...current[k] };
        current = current[k];
      }
      const lastKey = path[path.length - 1];
      if (value === undefined) {
        delete current[lastKey];
      } else {
        current[lastKey] = value;
      }
      return updated;
    });
  };

  // Generate env commands
  const envExportCommands = useMemo(() => {
    const url = `${(apiBase || 'http://localhost:8317').replace(/\/+$/, '')}/v1`;
    const envs: Record<string, string> = {};
    
    if (envCliApp === 'claude') {
      envs.ANTHROPIC_BASE_URL = url;
      envs.ANTHROPIC_API_KEY = primaryApiKey;
    } else if (envCliApp === 'codex') {
      envs.CODEX_API_BASE = url;
      envs.CODEX_API_KEY = primaryApiKey;
      envs.OPENAI_BASE_URL = url;
      envs.OPENAI_API_KEY = primaryApiKey;
    } else if (envCliApp === 'gemini') {
      envs.GEMINI_API_BASE = url;
      envs.GEMINI_API_KEY = primaryApiKey;
    } else {
      envs.OPENAI_BASE_URL = url;
      envs.OPENAI_API_KEY = primaryApiKey;
    }

    return Object.entries(envs).map(([k, v]) => {
      if (envShell === 'bash') {
        return `export ${k}="${v}"`;
      } else if (envShell === 'powershell') {
        return `$env:${k} = "${v}"`;
      } else {
        return `set ${k}=${v}`;
      }
    }).join('\n');
  }, [envCliApp, envShell, apiBase, primaryApiKey]);

  return (
    <div className={styles.container}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>{t('opencode.title', { defaultValue: 'OpenCode & CLI Tools Integration' })}</h1>
          <p className={styles.cardDesc}>
            {t('opencode.subtitle', { defaultValue: 'Remotely configure orchestrators, fallback chains, and sync configurations to Codex, Claude and Cursor.' })}
          </p>
        </div>
        <div className={styles.tabBar}>
          <button
            type="button"
            className={`${styles.tabItem} ${activeTab === 'generate' ? styles.tabActive : ''}`}
            onClick={() => setActiveTab('generate')}
          >
            {t('opencode.tabs.generate', { defaultValue: 'OpenCode Orchestrator' })}
          </button>
          <button
            type="button"
            className={`${styles.tabItem} ${activeTab === 'integrate' ? styles.tabActive : ''}`}
            onClick={() => setActiveTab('integrate')}
          >
            {t('opencode.tabs.integrate', { defaultValue: 'CLI Tools Appending' })}
          </button>
          <button
            type="button"
            className={`${styles.tabItem} ${activeTab === 'sync' ? styles.tabActive : ''}`}
            onClick={() => setActiveTab('sync')}
          >
            {t('opencode.tabs.sync', { defaultValue: 'OpenCode Sync Service' })}
          </button>
        </div>
      </div>

      <div className={styles.content}>
        {activeTab === 'generate' && (
          <div className={styles.grid}>
            {/* Left Panel: Settings */}
            <div className="space-y-4">
              <Card className="p-4">
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    <IconSettings size={18} />
                    {t('opencode.orchestration_settings', { defaultValue: 'Orchestrator Settings' })}
                  </h2>
                  <div className={styles.tabBar}>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${variant === 'normal' ? styles.tabActive : ''}`}
                      onClick={() => setVariant('normal')}
                    >
                      Oh-My-OpenCode (Normal)
                    </button>
                    <button
                      type="button"
                      className={`${styles.tabItem} ${variant === 'slim' ? styles.tabActive : ''}`}
                      onClick={() => setVariant('slim')}
                    >
                      Oh-My-OpenCode Slim
                    </button>
                  </div>
                </div>

                {variant === 'normal' ? (
                  <div className="space-y-4">
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Select Preset Configuration</label>
                      <select
                        className={styles.select}
                        value={normalPreset}
                        onChange={(e) => setNormalPreset(e.target.value)}
                      >
                        <option value="default">Default (Balanced Reliability)</option>
                        <option value="developer">Developer (Fast & Detailed)</option>
                        <option value="researcher">Researcher (Advanced Search)</option>
                        <option value="coding-master">Coding Master (High performance)</option>
                      </select>
                    </div>

                    <div className="border-t border-[var(--border-color)] pt-3">
                       <h3 className="text-sm font-semibold mb-2">Agent Role Mappings (Dynamic Fallbacks)</h3>
                       <div className={styles.mappingGrid}>
                          {Object.entries(UPSTREAM_AGENT_CHAINS).map(([agent]) => {
                            const currentVal = normalOverrides.agents?.[agent]?.model || '';
                           return (
                             <div key={agent} className={styles.mappingCard}>
                               <div className={styles.mappingHeader}>
                                 <span className={styles.agentName}>{agent}</span>
                                 <span className={styles.agentLabel}>{AGENT_ROLE_LABELS[agent] || ''}</span>
                               </div>
                               <select
                                 className={styles.select}
                                 value={currentVal}
                                 onChange={(e) => {
                                   const updated = { ...normalOverrides };
                                   if (!updated.agents) updated.agents = {};
                                   updated.agents[agent] = {
                                     ...updated.agents[agent],
                                     model: e.target.value || undefined,
                                   };
                                   setNormalOverrides(updated);
                                 }}
                               >
                                 <option value="">Auto (Follow Chain)</option>
                                 {availableModelIds.map((m) => (
                                   <option key={m} value={m}>
                                     {m}
                                   </option>
                                 ))}
                               </select>
                             </div>
                           );
                         })}
                       </div>
                    </div>

                    {/* Advanced Section for Normal variant */}
                    <div className={styles.advancedSection}>
                      <div className={styles.advancedHeader} onClick={() => setIsAdvancedExpanded(!isAdvancedExpanded)}>
                        <span className={styles.advancedTitle}>
                          <IconSettings size={16} />
                          Advanced Orchestrator Options (Oh-My-OpenCode)
                        </span>
                        {isAdvancedExpanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                      </div>

                      {isAdvancedExpanded && (
                        <div className={styles.advancedContent}>
                          <div className="grid grid-cols-2 gap-4">
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Tmux Layout</label>
                              <select 
                                className={styles.select}
                                value={normalOverrides.tmux?.layout || 'main-vertical'}
                                onChange={(e) => updateNormalOverrideField(['tmux', 'layout'], e.target.value)}
                              >
                                {TMUX_LAYOUTS.map((l: string) => <option key={l} value={l}>{l}</option>)}
                              </select>
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Tmux Main Pane Size (%)</label>
                              <input 
                                type="number" 
                                className={styles.input} 
                                value={normalOverrides.tmux?.main_pane_size ?? 60} 
                                onChange={(e) => updateNormalOverrideField(['tmux', 'main_pane_size'], Number(e.target.value))}
                              />
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Tmux Main Pane Min Width</label>
                              <input 
                                type="number" 
                                className={styles.input} 
                                value={normalOverrides.tmux?.main_pane_min_width ?? 120} 
                                onChange={(e) => updateNormalOverrideField(['tmux', 'main_pane_min_width'], Number(e.target.value))}
                              />
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Tmux Agent Pane Min Width</label>
                              <input 
                                type="number" 
                                className={styles.input} 
                                value={normalOverrides.tmux?.agent_pane_min_width ?? 40} 
                                onChange={(e) => updateNormalOverrideField(['tmux', 'agent_pane_min_width'], Number(e.target.value))}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-color)] pt-3">
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Background Concurrency</label>
                              <input 
                                type="number" 
                                className={styles.input} 
                                value={normalOverrides.background_task?.defaultConcurrency ?? 5} 
                                onChange={(e) => updateNormalOverrideField(['background_task', 'defaultConcurrency'], Number(e.target.value))}
                              />
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Hashline Edit Mode</label>
                              <div className="flex items-center gap-2 mt-2">
                                <label className={styles.checkboxLabel}>
                                  <input 
                                    type="checkbox" 
                                    checked={normalOverrides.hashline_edit ?? false}
                                    onChange={(e) => updateNormalOverrideField(['hashline_edit'], e.target.checked)}
                                  />
                                  Enable Hashline Edit
                                </label>
                              </div>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Sisyphus Agent Settings</h4>
                            <div className={styles.checkboxGrid}>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.sisyphus_agent?.planner_enabled ?? true}
                                  onChange={(e) => updateNormalOverrideField(['sisyphus_agent', 'planner_enabled'], e.target.checked)}
                                />
                                Planner Enabled
                              </label>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.sisyphus_agent?.replace_plan ?? true}
                                  onChange={(e) => updateNormalOverrideField(['sisyphus_agent', 'replace_plan'], e.target.checked)}
                                />
                                Replace Plan
                              </label>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Git Master Options</h4>
                            <div className={styles.checkboxGrid}>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.git_master?.commit_footer ?? false}
                                  onChange={(e) => updateNormalOverrideField(['git_master', 'commit_footer'], e.target.checked)}
                                />
                                Commit Footer
                              </label>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.git_master?.include_co_authored_by ?? false}
                                  onChange={(e) => updateNormalOverrideField(['git_master', 'include_co_authored_by'], e.target.checked)}
                                />
                                Co-Authored Commits
                              </label>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Experimental Options</h4>
                            <div className={styles.checkboxGrid}>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.experimental?.aggressive_truncation ?? false}
                                  onChange={(e) => updateNormalOverrideField(['experimental', 'aggressive_truncation'], e.target.checked)}
                                />
                                Aggressive Truncation
                              </label>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={normalOverrides.experimental?.task_system ?? false}
                                  onChange={(e) => updateNormalOverrideField(['experimental', 'task_system'], e.target.checked)}
                                />
                                Task System (Beta)
                              </label>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Disabled Agent Skills</h4>
                            <div className={styles.checkboxGrid}>
                              {AVAILABLE_SKILLS.map((skill: string) => {
                                const isDisabled = normalOverrides.disabled_skills?.includes(skill) ?? false;
                                return (
                                  <label key={skill} className={styles.checkboxLabel}>
                                    <input 
                                      type="checkbox" 
                                      checked={isDisabled}
                                      onChange={(e) => {
                                        const currentList = normalOverrides.disabled_skills || [];
                                        const newList = e.target.checked 
                                          ? [...currentList, skill]
                                          : currentList.filter(s => s !== skill);
                                        updateNormalOverrideField(['disabled_skills'], newList.length > 0 ? newList : undefined);
                                      }}
                                    />
                                    {skill}
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Disabled Commands</h4>
                            <div className={styles.checkboxGrid}>
                              {AVAILABLE_COMMANDS.map((cmd: string) => {
                                const isDisabled = normalOverrides.disabled_commands?.includes(cmd) ?? false;
                                return (
                                  <label key={cmd} className={styles.checkboxLabel}>
                                    <input 
                                      type="checkbox" 
                                      checked={isDisabled}
                                      onChange={(e) => {
                                        const currentList = normalOverrides.disabled_commands || [];
                                        const newList = e.target.checked 
                                          ? [...currentList, cmd]
                                          : currentList.filter(c => c !== cmd);
                                        updateNormalOverrideField(['disabled_commands'], newList.length > 0 ? newList : undefined);
                                      }}
                                    />
                                    {cmd}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Slim Preset Configuration</label>
                      <select
                        className={styles.select}
                        value={slimOverrides.preset}
                        onChange={(e) => setSlimOverrides({ ...slimOverrides, preset: e.target.value })}
                      >
                        <option value="cliproxyapi">cliproxyapi (Local Proxy Recommended)</option>
                        <option value="lite">lite (Strict Lower Tokens)</option>
                      </select>
                    </div>

                    <div className="border-t border-[var(--border-color)] pt-3">
                      <h3 className="text-sm font-semibold mb-2 font-mono">Slim Agent Role Mappings</h3>
                      <div className={styles.mappingGrid}>
                        {SLIM_AGENTS.map((agent) => {
                          const currentVal = (slimOverrides.agents?.[agent]?.model as string) || '';
                          const role = SLIM_AGENT_ROLES[agent];
                          return (
                            <div key={agent} className={styles.mappingCard}>
                              <div className={styles.mappingHeader}>
                                <span className={styles.agentName}>{agent}</span>
                                <span className={styles.agentLabel}>{role?.label || ''}</span>
                              </div>
                              <select
                                className={styles.select}
                                value={currentVal}
                                onChange={(e) => {
                                  const updated = { ...slimOverrides };
                                  if (!updated.agents) updated.agents = {};
                                  updated.agents[agent] = {
                                    ...updated.agents[agent],
                                    model: e.target.value || undefined,
                                  };
                                  setSlimOverrides(updated);
                                }}
                              >
                                <option value="">Auto (Best of Tier {role?.tier})</option>
                                {availableModelIds.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Advanced Section for Slim Variant */}
                    <div className={styles.advancedSection}>
                      <div className={styles.advancedHeader} onClick={() => setIsAdvancedExpanded(!isAdvancedExpanded)}>
                        <span className={styles.advancedTitle}>
                          <IconSettings size={16} />
                          Advanced Orchestrator Options (Oh-My-OpenCode Slim)
                        </span>
                        {isAdvancedExpanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                      </div>

                      {isAdvancedExpanded && (
                        <div className={styles.advancedContent}>
                          <div className="grid grid-cols-2 gap-4">
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Multiplexer Type</label>
                              <select 
                                className={styles.select}
                                value={slimOverrides.multiplexer?.type || 'auto'}
                                onChange={(e) => updateSlimOverrideField(['multiplexer', 'type'], e.target.value)}
                              >
                                <option value="auto">Auto</option>
                                <option value="tmux">Tmux</option>
                                <option value="zellij">Zellij</option>
                                <option value="none">None</option>
                              </select>
                            </div>
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Multiplexer Layout</label>
                              <select 
                                className={styles.select}
                                value={slimOverrides.multiplexer?.layout || 'main-vertical'}
                                onChange={(e) => updateSlimOverrideField(['multiplexer', 'layout'], e.target.value)}
                              >
                                <option value="main-vertical">main-vertical</option>
                                <option value="main-horizontal">main-horizontal</option>
                                <option value="tiled">tiled</option>
                                <option value="even-horizontal">even-horizontal</option>
                                <option value="even-vertical">even-vertical</option>
                              </select>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Fallback & Failover</h4>
                            <div className={styles.checkboxGrid}>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={slimOverrides.fallback?.enabled ?? true}
                                  onChange={(e) => updateSlimOverrideField(['fallback', 'enabled'], e.target.checked)}
                                />
                                Enable Fallback
                              </label>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={slimOverrides.fallback?.retry_on_empty ?? true}
                                  onChange={(e) => updateSlimOverrideField(['fallback', 'retry_on_empty'], e.target.checked)}
                                />
                                Retry on Empty Output
                              </label>
                            </div>
                            <div className="grid grid-cols-2 gap-4 mt-3">
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Timeout (ms)</label>
                                <input 
                                  type="number" 
                                  className={styles.input} 
                                  value={slimOverrides.fallback?.timeoutMs ?? 15000} 
                                  onChange={(e) => updateSlimOverrideField(['fallback', 'timeoutMs'], Number(e.target.value))}
                                />
                              </div>
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Retry Delay (ms)</label>
                                <input 
                                  type="number" 
                                  className={styles.input} 
                                  value={slimOverrides.fallback?.retryDelayMs ?? 500} 
                                  onChange={(e) => updateSlimOverrideField(['fallback', 'retryDelayMs'], Number(e.target.value))}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3 grid grid-cols-2 gap-4">
                            <div className={styles.formGroup}>
                              <label className={styles.label}>Background Concurrency Limit</label>
                              <input 
                                type="number" 
                                className={styles.input} 
                                value={slimOverrides.background?.maxConcurrentStarts ?? 10} 
                                onChange={(e) => updateSlimOverrideField(['background', 'maxConcurrentStarts'], Number(e.target.value))}
                              />
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Q&A Interview System</h4>
                            <div className="grid grid-cols-2 gap-4">
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Max Questions / Round</label>
                                <input 
                                  type="number" 
                                  className={styles.input} 
                                  value={slimOverrides.interview?.maxQuestions ?? 2} 
                                  onChange={(e) => updateSlimOverrideField(['interview', 'maxQuestions'], Number(e.target.value))}
                                />
                              </div>
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Interview Output Folder</label>
                                <input 
                                  type="text" 
                                  className={styles.input} 
                                  value={slimOverrides.interview?.outputFolder || 'interview'} 
                                  onChange={(e) => updateSlimOverrideField(['interview', 'outputFolder'], e.target.value)}
                                />
                              </div>
                            </div>
                            <div className={styles.checkboxGrid + " mt-2"}>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={slimOverrides.interview?.autoOpenBrowser ?? true}
                                  onChange={(e) => updateSlimOverrideField(['interview', 'autoOpenBrowser'], e.target.checked)}
                                />
                                Auto-open Browser UI
                              </label>
                              <label className={styles.checkboxLabel}>
                                <input 
                                  type="checkbox" 
                                  checked={slimOverrides.interview?.dashboard ?? false}
                                  onChange={(e) => updateSlimOverrideField(['interview', 'dashboard'], e.target.checked)}
                                />
                                Dashboard Integration
                              </label>
                            </div>
                          </div>

                          <div className="border-t border-[var(--border-color)] pt-3">
                            <h4 className="text-xs font-semibold mb-2 text-[var(--text-secondary)]">Todo Auto-continuation</h4>
                            <div className="grid grid-cols-2 gap-4">
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Max Auto-continues</label>
                                <input 
                                  type="number" 
                                  className={styles.input} 
                                  value={slimOverrides.todoContinuation?.maxContinuations ?? 5} 
                                  onChange={(e) => updateSlimOverrideField(['todoContinuation', 'maxContinuations'], Number(e.target.value))}
                                />
                              </div>
                              <div className={styles.formGroup}>
                                <label className={styles.label}>Cooldown (ms)</label>
                                <input 
                                  type="number" 
                                  className={styles.input} 
                                  value={slimOverrides.todoContinuation?.cooldownMs ?? 3000} 
                                  onChange={(e) => updateSlimOverrideField(['todoContinuation', 'cooldownMs'], Number(e.target.value))}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </Card>

              {/* Instructions and Sync Status */}
              <Card className="p-4">
                <h2 className={styles.cardTitle}>
                  <IconCode size={18} />
                  Remote Management & Synchronization
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Save your configurations to the CLIProxyAPI server. The local OpenCode plugin can automatically fetch them from these remote endpoints:
                </p>

                <div className="mt-3 space-y-2">
                  <div className={styles.syncUrlCard}>
                    <div className="flex justify-between items-center text-xs">
                      <strong>opencode.json</strong>
                      <span className={`${styles.badge} ${syncStatus['opencode.json'] ? styles.badgeActive : styles.badgeWarning}`}>
                        {syncStatus['opencode.json'] ? 'Synchronized' : 'Not Synchronized'}
                      </span>
                    </div>
                    <div className={styles.copyInputGroup}>
                      <input readOnly value={getDownloadUrl('opencode.json')} />
                      <Button size="sm" onClick={() => handleCopy(getDownloadUrl('opencode.json'), 'opencode.json URL')}>
                        Copy URL
                      </Button>
                    </div>
                  </div>

                  {variant === 'normal' ? (
                    <div className={styles.syncUrlCard}>
                      <div className="flex justify-between items-center text-xs">
                        <strong>oh-my-openagent.json</strong>
                        <span className={`${styles.badge} ${syncStatus['oh-my-openagent.json'] ? styles.badgeActive : styles.badgeWarning}`}>
                          {syncStatus['oh-my-openagent.json'] ? 'Synchronized' : 'Not Synchronized'}
                        </span>
                      </div>
                      <div className={styles.copyInputGroup}>
                        <input readOnly value={getDownloadUrl('oh-my-openagent.json')} />
                        <Button size="sm" onClick={() => handleCopy(getDownloadUrl('oh-my-openagent.json'), 'Agent config URL')}>
                          Copy URL
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.syncUrlCard}>
                      <div className="flex justify-between items-center text-xs">
                        <strong>oh-my-opencode-slim.json</strong>
                        <span className={`${styles.badge} ${syncStatus['oh-my-opencode-slim.json'] ? styles.badgeActive : styles.badgeWarning}`}>
                          {syncStatus['oh-my-opencode-slim.json'] ? 'Synchronized' : 'Not Synchronized'}
                        </span>
                      </div>
                      <div className={styles.copyInputGroup}>
                        <input readOnly value={getDownloadUrl('oh-my-opencode-slim.json')} />
                        <Button size="sm" onClick={() => handleCopy(getDownloadUrl('oh-my-opencode-slim.json'), 'Slim agent config URL')}>
                          Copy URL
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className={styles.buttonRow}>
                  <Button variant="primary" onClick={handleSaveToServer}>
                    <IconCheck size={16} />
                    Sync / Save to Server
                  </Button>
                  <Button variant="secondary" onClick={checkSyncFiles} disabled={syncChecking}>
                    <IconRefreshCw size={16} className={syncChecking ? 'animate-spin' : ''} />
                    Refresh Server Status
                  </Button>
                </div>
              </Card>
            </div>

            {/* Right Panel: Previews */}
            <div className="space-y-4">
              {/* opencode.json config preview */}
              <div className={styles.previewBox}>
                <div className={styles.previewHeader}>
                  <span className={styles.previewTitle}>opencode.json</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => handleCopy(generatedOpenCodeJson, 'opencode.json')}>
                      Copy
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleDownload('opencode.json', generatedOpenCodeJson)}>
                      <IconDownload size={14} />
                    </Button>
                  </div>
                </div>
                <pre className={styles.previewCode}>
                  <code>{generatedOpenCodeJson}</code>
                </pre>
              </div>

              {/* oh-my-openagent.json or oh-my-opencode-slim.json preview */}
              <div className={styles.previewBox}>
                <div className={styles.previewHeader}>
                  <span className={styles.previewTitle}>
                    {variant === 'normal' ? 'oh-my-openagent.json' : 'oh-my-opencode-slim.json'}
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => handleCopy(currentPreviewCode, 'Agent Config')}>
                      Copy
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        handleDownload(
                          variant === 'normal' ? 'oh-my-openagent.json' : 'oh-my-opencode-slim.json',
                          currentPreviewCode
                        )
                      }
                    >
                      <IconDownload size={14} />
                    </Button>
                  </div>
                </div>
                <pre className={styles.previewCode}>
                  <code>{currentPreviewCode}</code>
                </pre>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'integrate' && (
          <div className="space-y-6">
            {/* Environment Export Section */}
            <Card className="p-4">
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  <IconCode size={18} />
                  CLI Applications Env Export
                </h2>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mb-4">
                Export target environment variables to route CLI tools (like Claude Code, Codex, or Gemini CLI) through your CLIProxyAPI. Run these commands in your shell before starting the CLI.
              </p>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div className={styles.formGroup}>
                  <label className={styles.label}>Select CLI Application</label>
                  <select 
                    className={styles.select}
                    value={envCliApp}
                    onChange={(e: any) => setEnvCliApp(e.target.value)}
                  >
                    <option value="claude">Claude Code (claudecode)</option>
                    <option value="codex">Codex CLI (codex)</option>
                    <option value="gemini">Gemini / Antigravity CLI</option>
                    <option value="openai">OpenAI Compatible CLI</option>
                  </select>
                </div>
                
                <div className={styles.formGroup}>
                  <label className={styles.label}>Select Shell Environment</label>
                  <select 
                    className={styles.select}
                    value={envShell}
                    onChange={(e: any) => setEnvShell(e.target.value)}
                  >
                    <option value="bash">Bash / Zsh (Linux & macOS)</option>
                    <option value="powershell">PowerShell (Windows / Cross-platform)</option>
                    <option value="cmd">Windows Command Prompt (cmd.exe)</option>
                  </select>
                </div>
                
                <div className="flex items-end pb-3">
                  <Button variant="primary" onClick={() => handleCopy(envExportCommands, 'Shell Commands')}>
                    Copy Commands
                  </Button>
                </div>
              </div>

              <div className={styles.previewBox}>
                <div className={styles.previewHeader}>
                  <span className={styles.previewTitle}>Terminal Shell Commands</span>
                </div>
                <pre className={styles.previewCode} style={{ maxHeight: '180px' }}>
                  <code>{envExportCommands}</code>
                </pre>
              </div>
            </Card>

            <Card className="p-4">
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  <IconCode size={18} />
                  Append Provider to Local CLI Tools Configs
                </h2>
                <div className={styles.tabBar}>
                  <button
                    type="button"
                    className={`${styles.tabItem} ${integrationTool === 'claude' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setIntegrationTool('claude');
                      setExistingConfigInput('');
                      setMergedConfigOutput('');
                    }}
                  >
                    Claude Code
                  </button>
                  <button
                    type="button"
                    className={`${styles.tabItem} ${integrationTool === 'cursor' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setIntegrationTool('cursor');
                      setExistingConfigInput('');
                      setMergedConfigOutput('');
                    }}
                  >
                    Cursor IDE
                  </button>
                  <button
                    type="button"
                    className={`${styles.tabItem} ${integrationTool === 'codex' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setIntegrationTool('codex');
                      setExistingConfigInput('');
                      setMergedConfigOutput('');
                    }}
                  >
                    Codex CLI
                  </button>
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)] mb-4">
                Paste your existing configuration file below. We will **append** CLIProxyAPI as a custom provider and output the merged result. This will **never overwrite** your existing settings or keys.
              </p>

              <div className={styles.integrationForm}>
                {/* Left Column: Input */}
                <div className="space-y-4">
                  <div className={styles.formGroup}>
                    <label className={styles.label}>
                      {integrationTool === 'claude' && 'Existing settings.json (~/.claude/settings.json)'}
                      {integrationTool === 'cursor' && 'Existing settings.json (~/.config/Cursor/User/settings.json)'}
                      {integrationTool === 'codex' && 'Existing config.toml (~/.codex/config.toml)'}
                    </label>
                    <textarea
                      className={styles.textarea}
                      placeholder={
                        integrationTool === 'codex'
                          ? '# Paste your config.toml contents here...'
                          : '{\n  // Paste your settings.json contents here...\n}'
                      }
                      value={existingConfigInput}
                      onChange={(e) => setExistingConfigInput(e.target.value)}
                    />
                  </div>

                  <Button variant="primary" onClick={handleAppendIntegration}>
                    <IconCheck size={16} />
                    Append CLIProxyAPI Provider
                  </Button>
                </div>

                {/* Right Column: Output Preview */}
                <div className="space-y-4">
                  <div className={styles.previewBox}>
                    <div className={styles.previewHeader}>
                      <span className={styles.previewTitle}>Merged Output Config</span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!mergedConfigOutput}
                          onClick={() => handleCopy(mergedConfigOutput, 'Merged Configuration')}
                        >
                          Copy Result
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!mergedConfigOutput}
                          onClick={() =>
                            handleDownload(
                              integrationTool === 'codex' ? 'config.toml' : 'settings.json',
                              mergedConfigOutput
                            )
                          }
                        >
                          <IconDownload size={14} />
                        </Button>
                      </div>
                    </div>
                    <pre className={styles.previewCode}>
                      <code>{mergedConfigOutput || '# Appended config output will be shown here...'}</code>
                    </pre>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'sync' && (
          <div className="space-y-6">
            <Card className="p-4">
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  <IconCode size={18} />
                  OpenCode Config Sync Tokens
                </h2>
                <Button onClick={handleGenerateToken} disabled={generatingToken}>
                  {generatingToken ? 'Generating...' : 'Generate Token'}
                </Button>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mb-4">
                Generate and manage sync tokens to securely hook the `opencode-cliproxyapi-sync` plugin. These tokens allow your local CLI orchestrator to fetch the configured routing maps, providers, and fallbacks automatically on startup.
              </p>

              {generatedToken && (
                <div className={styles.generatedTokenBox}>
                  <div className="flex justify-between items-center text-xs font-semibold text-emerald-500">
                    <span>New Sync Token Generated (Show Once Warning)</span>
                    <button className={styles.iconButton} onClick={() => setGeneratedToken(null)}>✕</button>
                  </div>
                  <div className={styles.tokenValue}>{generatedToken}</div>
                  <p className="text-xs text-amber-500">
                    Make sure to copy this token now. For security reasons, it cannot be shown to you again after this notice is closed.
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => handleCopy(generatedToken, 'Sync Token')}>
                      Copy to Clipboard
                    </Button>
                  </div>
                </div>
              )}

              {syncTokensLoading ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                  <IconRefreshCw size={20} className="animate-spin inline mr-2" />
                  Loading sync tokens from server...
                </div>
              ) : syncTokens.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)] border border-dashed border-[var(--border-color)] rounded-md">
                  No active sync tokens found. Generate a token to configure local OpenCode sync.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className={styles.tokenTable}>
                    <thead>
                      <tr>
                        <th>Token Name</th>
                        <th>Created At</th>
                        <th>Last Used</th>
                        <th>Sync API Key</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {syncTokens.map(token => (
                        <tr key={token.id}>
                          <td>{token.name}</td>
                          <td>{new Date(token.createdAt).toLocaleString()}</td>
                          <td>{token.lastUsedAt ? new Date(token.lastUsedAt).toLocaleString() : 'Never'}</td>
                          <td>
                            <select
                              className={styles.select}
                              style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                              value={token.syncApiKeyId || ''}
                              onChange={(e) => handleUpdateTokenApiKey(token.id, e.target.value)}
                            >
                              <option value="">Auto (first available)</option>
                              {availableApiKeys.map(k => (
                                <option key={k.id} value={k.id}>{k.name}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <button
                              className={styles.iconButton}
                              style={{ color: 'var(--error-color, #ef4444)' }}
                              onClick={() => handleDeleteToken(token.id)}
                            >
                              <IconTrash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="p-4">
              <div className={styles.cardHeader} style={{ cursor: 'pointer' }} onClick={() => setShowInstructions(!showInstructions)}>
                <h2 className={styles.cardTitle}>
                  <IconCode size={18} />
                  How to configure opencode-cliproxyapi-sync plugin
                </h2>
                {showInstructions ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
              </div>

              {showInstructions && (
                <div className={styles.tokenInstructions}>
                  <ol>
                    <li>
                      <strong>Add the sync plugin in your local OpenCode config profile</strong>:
                      <p className="text-xs mt-1">In your local `opencode.jsonc`, add `opencode-cliproxyapi-sync@latest` into the plugin array:</p>
                      <pre className={styles.previewCode} style={{ maxHeight: '80px', marginTop: '6px' }}>
                        <code>{`"plugin": [
  "opencode-cliproxyapi-sync@latest",
  "oh-my-openagent@latest"
]`}</code>
                      </pre>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-1">Note: OpenCode will download the plugin from npm on next startup.</p>
                    </li>
                    <li>
                      <strong>Create local config file</strong>:
                      <p className="text-xs mt-1">Create the plugin config file at the standard path: <code className="font-mono text-emerald-500">~/.config/opencode-cliproxyapi-sync/config.json</code> (or corresponding path if using named profiles) and paste the following structure:</p>
                      <pre className={styles.previewCode} style={{ maxHeight: '160px', marginTop: '6px' }}>
                        <code>{`{
  "dashboardUrl": "${window.location.origin}",
  "syncToken": "PASTE_YOUR_SYNC_TOKEN_HERE",
  "lastKnownVersion": null
}`}</code>
                      </pre>
                    </li>
                    <li>
                      <strong>Run OpenCode</strong>:
                      <p className="text-xs mt-1">Run any task using OpenCode in your CLI terminal. The sync plugin will pull the remote configurations directly from this proxy management center, keeping your models, fallback chains, and integrations automatically synchronized.</p>
                    </li>
                  </ol>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

import { apiClient } from './client';
import { useAuthStore } from '@/stores';

export interface SyncToken {
  id: string;
  name: string;
  syncApiKeyId: string | null;
  syncApiKeyName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AvailableApiKey {
  id: string;
  name: string;
}

export const configSyncApi = {
  getTokens: async (): Promise<{ tokens: SyncToken[]; apiKeys: AvailableApiKey[] }> => {
    const apiBase = useAuthStore.getState().apiBase || '';
    const baseUrl = apiBase.replace(/\/+$/, '');
    return apiClient.get(`${baseUrl}/api/config-sync/tokens`);
  },

  generateToken: async (): Promise<{
    id: string;
    token: string;
    name: string;
    syncApiKeyId: string | null;
    createdAt: string;
  }> => {
    const apiBase = useAuthStore.getState().apiBase || '';
    const baseUrl = apiBase.replace(/\/+$/, '');
    return apiClient.post(`${baseUrl}/api/config-sync/tokens`);
  },

  deleteToken: async (id: string): Promise<unknown> => {
    const apiBase = useAuthStore.getState().apiBase || '';
    const baseUrl = apiBase.replace(/\/+$/, '');
    return apiClient.delete(`${baseUrl}/api/config-sync/tokens/${id}`);
  },

  updateTokenApiKey: async (tokenId: string, apiKeyId: string | null): Promise<unknown> => {
    const apiBase = useAuthStore.getState().apiBase || '';
    const baseUrl = apiBase.replace(/\/+$/, '');
    return apiClient.patch(`${baseUrl}/api/config-sync/tokens/${tokenId}`, {
      syncApiKey: apiKeyId,
    });
  },
};

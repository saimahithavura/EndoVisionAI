const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export const resolveAuthenticatedImageUrl = (url?: string | null): string | null => {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  const fullUrl = url.startsWith('http://') || url.startsWith('https://')
    ? url
    : `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
  if (fullUrl.includes('/api/xray/image/') && !/[?&]token=/.test(fullUrl)) {
    const token = localStorage.getItem('endovision_token');
    if (token) {
      const separator = fullUrl.includes('?') ? '&' : '?';
      return `${fullUrl}${separator}token=${encodeURIComponent(token)}`;
    }
  }
  return fullUrl;
};

let unauthorizedCallback: (() => void) | null = null;

export const setOnUnauthorized = (callback: () => void) => {
  unauthorizedCallback = callback;
};

const getHeaders = (isMultipart = false) => {
  const headers: Record<string, string> = {};
  if (!isMultipart) {
    headers['Content-Type'] = 'application/json';
  }
  const token = localStorage.getItem('endovision_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

const handleResponse = async (res: Response) => {
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      if (unauthorizedCallback) {
        unauthorizedCallback();
      }
    }
    let errMsg = `Request failed with status ${res.status}`;
    try {
      const errorData = await res.json();
      errMsg = errorData.error || errMsg;
    } catch {
      // Ignore json parse error
    }
    throw new Error(errMsg);
  }
  return res.json();
};

export interface ToothAxisMeasurement {
  status: 'Experimental Axis Measured' | 'Axis Extraction Unsuccessful';
  measuredAngleDeg: number | null;
  referenceAxis: string;
  isCalibrated: boolean;
  contourAreaPixels?: number;
  elongationRatio?: number;
  solidity?: number;
  pcaVarianceRatio?: number;
  reason?: string | null;
}

export interface ImageQualityMetrics {
  rating: 'Good' | 'Moderate' | 'Poor';
  summary: string;
  resolution: string;
  width: number;
  height: number;
  laplacianVariance: number;
  brightnessMean: number;
  contrastStd: number;
  underexposedPercent: number;
  overexposedPercent: number;
  dynamicRange: number;
  exposureStatus: string;
}

export interface ExperimentalSegmentation {
  model: string;
  target: string;
  status: string;
  overlayFilename?: string;
  overlayUrl?: string | null;
  inputSize?: number;
  maskPixels?: number;
  maskCoveragePercent?: number;
  regionCount?: number;
  largestRegionPixels?: number;
  maxProbability?: number | null;
  meanMaskProbability?: number | null;
  toothAxis?: ToothAxisMeasurement | null;
  imageQuality?: ImageQualityMetrics | null;
  disclaimer?: string;
}

export interface AnalysisRecord {
  id: number;
  patientId: string;
  patientName: string;
  age: string;
  gender: string;
  previousTreatments: string;
  toothInfo: string;
  isCorrect: boolean;
  badgeText: string;
  confidence: number | null;
  riskLevel: string;
  imageUrl?: string;
  overlayUrl?: string | null;
  maxProbability?: number | null;
  imageQuality?: ImageQualityMetrics | null;
  experimentalSegmentation?: ExperimentalSegmentation | null;
  diagnoses: Array<{ finding: string; status: string; details: string }>;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  text: string;
  type: string;
  read: number;
  createdAt: string;
}

export interface UserProfile {
  name: string;
  age: string;
  gender: string;
  phone: string;
  email: string;
  hospital: string;
  specialization: string;
  experience: string;
  avatar?: string;
}

export interface UserSettings {
  notificationsEnabled: number; // 0 or 1
  theme: string;
  language: string;
  toothSystem: string;
  aiThreshold: number;
}

export const apiService = {
  // Auth
  async login(body: any) {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async register(body: any) {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async getProfile(): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      method: 'GET',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async updateProfile(body: Partial<UserProfile>) {
    const res = await fetch(`${API_BASE_URL}/auth/profile`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async uploadProfilePicture(file: File) {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await fetch(`${API_BASE_URL}/auth/profile-picture`, {
      method: 'POST',
      headers: getHeaders(true),
      body: formData,
    });
    return handleResponse(res);
  },

  async removeProfilePicture() {
    const res = await fetch(`${API_BASE_URL}/auth/profile-picture`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async forgotPassword(email: string) {
    const res = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ email }),
    });
    return handleResponse(res);
  },

  async verifyCode(email: string, code: string) {
    const res = await fetch(`${API_BASE_URL}/auth/verify-code`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ email, code }),
    });
    return handleResponse(res);
  },

  async resetPassword(email: string, code: string, newPassword: string) {
    const res = await fetch(`${API_BASE_URL}/auth/reset-password`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ email, code, newPassword }),
    });
    return handleResponse(res);
  },

  // Settings
  async getSettings(): Promise<UserSettings> {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      method: 'GET',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async updateSettings(body: Partial<UserSettings>) {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  // Notifications
  async getNotifications(): Promise<NotificationItem[]> {
    const res = await fetch(`${API_BASE_URL}/notifications`, {
      method: 'GET',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async markNotificationsRead(id?: number) {
    const res = await fetch(`${API_BASE_URL}/notifications/read`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(id ? { id } : {}),
    });
    return handleResponse(res);
  },

  // Analyses / XRay Uploads
  async uploadXray(formData: FormData): Promise<AnalysisRecord> {
    const res = await fetch(`${API_BASE_URL}/xray/upload`, {
      method: 'POST',
      headers: getHeaders(true),
      body: formData,
    });
    return handleResponse(res);
  },

  async getHistory(): Promise<AnalysisRecord[]> {
    const res = await fetch(`${API_BASE_URL}/xray/history`, {
      method: 'GET',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async clearHistory() {
    const res = await fetch(`${API_BASE_URL}/xray/clear-history`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  getReportPrintUrl(id: number): string {
    const token = localStorage.getItem('endovision_token');
    return `${API_BASE_URL}/xray/report/${id}?token=${token || ''}`;
  }
};

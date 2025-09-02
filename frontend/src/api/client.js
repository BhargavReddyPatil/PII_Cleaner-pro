import axios from 'axios';

const API_BASE_URL = 'http://127.0.0.1:8085';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30 second timeout
});

// Helper function to map backend method names to frontend display names
const mapBackendMethodToFrontend = (method) => {
  return method === 'mask' ? 'anonymize' : method;
};

// Helper function to transform backend response data for frontend
const transformResponseData = (data) => {
  if (data && data.piiMatches) {
    data.piiMatches = data.piiMatches.map((match) => ({
      ...match,
      deidMethod: mapBackendMethodToFrontend(match.deidMethod || 'mask')
    }));
  }
  return data;
};

export const apiClient = {
  // Health check
  health: async () => {
    const response = await api.get('/health');
    return response.data;
  },

  // Upload and scan file (comprehensive - detects ALL PII types)
  uploadFile: async (file, deidMethod = 'anonymize') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('options', JSON.stringify({
      deid_method: deidMethod === 'anonymize' ? 'mask' : deidMethod, // Map frontend 'anonymize' to backend 'mask'
      confidence_threshold: 0.5
    }));

    const response = await api.post('/api/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  // Upload and scan file (with specific options)
  scanFile: async (file, options) => {
    const formData = new FormData();
    formData.append('file', file);
    
    // Map frontend 'anonymize' to backend 'mask'
    const backendOptions = {
      ...options,
      method: options.method === 'anonymize' ? 'mask' : options.method
    };
    
    formData.append('options', JSON.stringify(backendOptions));

    const response = await api.post('/api/scan', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  // Get job status
  getJobStatus: async (jobId) => {
    const response = await api.get(`/api/result/${jobId}`);
    return transformResponseData(response.data);
  },

  // Get scan result
  getScanResult: async (jobId) => {
    const response = await api.get(`/api/result/${jobId}`);
    return transformResponseData(response.data);
  },

  // Save edits to PII matches
  saveEdits: async (jobId, edits) => {
    const response = await api.post(`/api/save-edits/${jobId}`, { 
      edits: edits  // Send edits directly since they now match the expected format
    });
    return response.data;
  },

  // Download de-identified file
  downloadFile: async (jobId) => {
    const response = await api.get(`/api/download/${jobId}`, {
      responseType: 'blob',
    });
    return response.data;
  },

  // Download scan report
  downloadReport: async (jobId) => {
    const response = await api.get(`/api/download-report/${jobId}`, {
      responseType: 'blob',
    });
    return response.data;
  },

  // List all jobs
  listJobs: async () => {
    const response = await api.get('/api/jobs');
    return response.data;
  },

  // Delete job
  deleteJob: async (jobId) => {
    const response = await api.delete(`/api/jobs/${jobId}`);
    return response.data;
  },
};

export default apiClient;

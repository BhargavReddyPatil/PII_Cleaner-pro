import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import ThemeToggle from '../components/ThemeToggle';

const UploadPage = () => {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const fileInputRef = React.useRef(null);
  
  // PII type selection
  const [selectedTypes, setSelectedTypes] = useState(['EMAIL', 'PAN', 'PHONE']);
  
  // Single de-identification method for all types
  const [selectedMethod, setSelectedMethod] = useState('anonymize');

  const isValidFileType = (file) => {
    const validTypes = ['.csv', '.txt'];
    return validTypes.some(type => file.name.toLowerCase().endsWith(type));
  };

  const piiTypes = [
    { key: 'AADHAAR', label: 'Aadhaar Numbers', description: 'Indian national ID (12 digits)' },
    { key: 'PAN', label: 'PAN Numbers', description: 'Permanent Account Number (ABCDE1234F)' },
    { key: 'EMAIL', label: 'Email Addresses', description: 'Email addresses (user@domain.com)' },
    { key: 'PHONE', label: 'Phone Numbers', description: 'Indian phone numbers (+91 9876543210)' },
    { key: 'CREDIT_CARD', label: 'Credit Cards', description: 'Credit card numbers (validated with Luhn)' }
  ];

  const deidOptions = [
    { key: 'anonymize', label: 'Anonymize', description: 'Replace with asterisks (AB***EF)' },
    { key: 'pseudonymize', label: 'Pseudonymize', description: 'Replace with hash (a1b2c3d4)' }
  ];

  const handleDrag = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      // Only set dragActive to false if we're leaving the drop zone entirely
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX;
      const y = e.clientY;
      
      if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
        setDragActive(false);
      }
    }
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (isValidFileType(droppedFile)) {
        setFile(droppedFile);
        setError(null);
      } else {
        setError('Please upload a CSV or TXT file only');
      }
    }
  }, []);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (isValidFileType(selectedFile)) {
        setFile(selectedFile);
        setError(null);
      } else {
        setError('Please upload a CSV or TXT file only');
        e.target.value = ''; // Clear the input
      }
    }
  };

  const handleTypeToggle = (type) => {
    setSelectedTypes((prev) => 
      prev.includes(type) 
        ? prev.filter((t) => t !== type)
        : [...prev, type]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!file) {
      setError('Please select a file to upload');
      return;
    }

    if (selectedTypes.length === 0) {
      setError('Please select at least one PII type to detect');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      // Use strict type filtering with single method policy
      const options = {
        types: selectedTypes,
        method: selectedMethod,
        csv: {
          hasHeader: true,
          columnsToScan: undefined
        }
      };

      const result = await apiClient.scanFile(file, options);
      
      // Navigate to results page
      navigate(`/results/${result.jobId}`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to upload and scan file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-blue-50 dark:from-gray-900 dark:via-gray-850 dark:to-gray-800 py-8 px-4 transition-all duration-300">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Enhanced Header with Modern Gradient & Glass Effect */}
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-xl rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
          <div className="px-8 py-8 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 dark:from-blue-700 dark:via-indigo-700 dark:to-purple-700 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-white/10 to-transparent"></div>
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-white/5 rounded-full blur-2xl"></div>
            <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-white/5 rounded-full blur-xl"></div>
            
            <div className="relative flex justify-between items-center">
              <div className="text-white space-y-3">
                <h1 className="text-4xl font-black mb-2 flex items-center">
                  <div className="w-14 h-14 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center mr-4 shadow-lg">
                    <span className="text-2xl">🔒</span>
                  </div>
                  <div>
                    <div className="bg-gradient-to-r from-white to-blue-100 bg-clip-text text-transparent">
                      PII Cleaner
                    </div>
                    <div className="text-sm font-normal text-blue-100 opacity-90">Professional Data Protection</div>
                  </div>
                </h1>
                <div className="flex items-start space-x-3 max-w-2xl">
                  <div className="w-6 h-6 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0 mt-1">
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                  </div>
                  <p className="text-blue-100 text-lg leading-relaxed">
                    Upload your files to automatically detect, analyze, and de-identify personally identifiable information with enterprise-grade security and precision
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-4">
                <div className="hidden md:flex items-center space-x-2 bg-white/10 backdrop-blur-sm rounded-xl px-4 py-2">
                  <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                  <span className="text-white text-sm font-medium">System Ready</span>
                </div>
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>

        {/* Main Content Card with Glass Morphism */}
        <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-xl rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
          <form onSubmit={handleSubmit} className="p-10 space-y-10">
            {/* File Upload Section with Premium Design */}
            <div className="space-y-6">
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center space-x-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 via-green-500 to-teal-600 rounded-2xl flex items-center justify-center text-white shadow-xl">
                    <span className="text-xl">📁</span>
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white">File Upload</h2>
                    <p className="text-gray-600 dark:text-gray-400 text-sm">Select your data file for PII analysis</p>
                  </div>
                </div>
                <div className="hidden md:flex items-center space-x-2 text-sm text-gray-500 dark:text-gray-400">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Step 1 of 3
                </div>
              </div>
              
              <div
                className={`relative border-2 border-dashed rounded-2xl p-16 text-center transition-all duration-500 group ${
                  dragActive 
                    ? 'border-blue-400 bg-gradient-to-br from-blue-50/80 via-indigo-50/60 to-purple-50/80 dark:from-blue-900/30 dark:via-indigo-900/20 dark:to-purple-900/30 shadow-2xl transform scale-[1.02] backdrop-blur-sm' 
                    : file 
                    ? 'border-emerald-400 bg-gradient-to-br from-emerald-50/80 via-green-50/60 to-teal-50/80 dark:from-emerald-900/30 dark:via-green-900/20 dark:to-teal-900/30 shadow-xl backdrop-blur-sm'
                    : 'border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-gradient-to-br hover:from-gray-50/50 hover:to-blue-50/50 dark:hover:from-gray-800/50 dark:hover:to-gray-700/50 hover:shadow-xl hover:scale-[1.01] backdrop-blur-sm'
                }`}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
              >
                {/* Animated Background Elements */}
                <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
                  <div className="absolute -top-20 -right-20 w-40 h-40 bg-gradient-to-br from-blue-400/10 to-purple-400/10 rounded-full blur-3xl group-hover:animate-pulse"></div>
                  <div className="absolute -bottom-20 -left-20 w-32 h-32 bg-gradient-to-br from-emerald-400/10 to-teal-400/10 rounded-full blur-2xl group-hover:animate-pulse" style={{animationDelay: '0.5s'}}></div>
                </div>
                
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-30"
                />
                
                {file ? (
                  <div className="relative z-20 space-y-6">
                    <div className="text-emerald-600 dark:text-emerald-400">
                      <div className="relative inline-block">
                        <svg className="mx-auto h-20 w-20 drop-shadow-lg" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <div className="absolute -top-2 -right-2 w-6 h-6 bg-emerald-500 rounded-full flex items-center justify-center text-white text-xs animate-bounce">
                          ✓
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-xl p-4 border border-emerald-200 dark:border-emerald-700">
                        <p className="text-xl font-bold text-gray-900 dark:text-white flex items-center justify-center mb-3">
                          <svg className="h-6 w-6 mr-3 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          {file.name}
                        </p>
                        <div className="flex items-center justify-center space-x-6 text-sm">
                          <div className="flex items-center bg-gray-100 dark:bg-gray-700 px-4 py-2 rounded-full shadow-sm">
                            <svg className="h-4 w-4 mr-2 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4V2a1 1 0 011-1h8a1 1 0 011 1v2h4a1 1 0 110 2h-1v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6H2a1 1 0 110-2h4z" />
                            </svg>
                            <span className="font-medium text-gray-700 dark:text-gray-300">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                          </div>
                          <div className={`flex items-center px-4 py-2 rounded-full shadow-sm font-medium ${
                            isValidFileType(file) 
                              ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300' 
                              : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
                          }`}>
                            <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                                    d={isValidFileType(file) ? "M5 13l4 4L19 7" : "M6 18L18 6M6 6l12 12"} />
                            </svg>
                            {isValidFileType(file) ? 'Supported Format' : 'Unsupported Format'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFile(null)}
                        className="inline-flex items-center px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        Remove File
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative z-20 space-y-8">
                    <div className="relative inline-block">
                      <div className="relative">
                        <svg className="mx-auto h-24 w-24 text-gray-400 dark:text-gray-500 group-hover:text-blue-500 dark:group-hover:text-blue-400 transition-colors duration-300" stroke="currentColor" fill="none" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                        <div className="absolute -top-3 -right-3 w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white text-lg shadow-lg animate-bounce">
                          ✨
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <p className="text-2xl font-bold text-gray-900 dark:text-white">
                          Drag & drop your file here
                        </p>
                        <p className="text-lg text-gray-600 dark:text-gray-400">
                          or <button 
                            type="button" 
                            onClick={() => fileInputRef.current?.click()}
                            className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold underline decoration-2 underline-offset-2 transition-colors"
                          >
                            browse files
                          </button>
                        </p>
                      </div>
                      <div className="space-y-3">
                        <p className="text-gray-600 dark:text-gray-300 text-base">
                          Supports CSV and TXT files up to 10MB
                        </p>
                        <div className="flex justify-center space-x-6">
                          <div className="flex items-center bg-white/80 dark:bg-gray-700/80 backdrop-blur-sm px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-600 shadow-sm">
                            <span className="text-2xl mr-3">�</span>
                            <div className="text-left">
                              <div className="font-semibold text-gray-900 dark:text-white text-sm">CSV Files</div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">Structured data</div>
                            </div>
                          </div>
                          <div className="flex items-center bg-white/80 dark:bg-gray-700/80 backdrop-blur-sm px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-600 shadow-sm">
                            <span className="text-2xl mr-3">�</span>
                            <div className="text-left">
                              <div className="font-semibold text-gray-900 dark:text-white text-sm">TXT Files</div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">Plain text</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

          {/* Enhanced PII Type Selection with Premium Design */}
          <div className="space-y-6">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-600 rounded-2xl flex items-center justify-center text-white shadow-xl">
                  <span className="text-xl">🔍</span>
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-white">PII Detection Types</h2>
                  <p className="text-gray-600 dark:text-gray-400 text-sm">Choose data types to scan and analyze</p>
                </div>
              </div>
              <div className="hidden md:flex items-center space-x-2 text-sm text-gray-500 dark:text-gray-400">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Step 2 of 3
              </div>
            </div>
            
            <div className="bg-gradient-to-br from-violet-50/80 via-purple-50/60 to-fuchsia-50/80 dark:from-violet-900/20 dark:via-purple-900/15 dark:to-fuchsia-900/20 backdrop-blur-sm p-8 rounded-2xl border border-violet-200 dark:border-violet-700 shadow-lg">
              <div className="flex items-start space-x-4 mb-8">
                <div className="w-8 h-8 bg-gradient-to-br from-violet-500 to-purple-600 rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-lg">
                  <span className="text-lg">💡</span>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white mb-2">Smart Detection Engine</h3>
                  <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                    Our AI-powered system will analyze your data for the selected PII types using advanced pattern recognition, 
                    algorithmic validation, and confidence scoring to ensure maximum accuracy.
                  </p>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {piiTypes.map((type, index) => {
                  const isSelected = selectedTypes.includes(type.key);
                  const iconMap = {
                    'AADHAAR': { icon: '🆔', gradient: 'from-red-500 to-pink-600' },
                    'PAN': { icon: '🏦', gradient: 'from-blue-500 to-cyan-600' },
                    'EMAIL': { icon: '📧', gradient: 'from-green-500 to-emerald-600' },
                    'PHONE': { icon: '📱', gradient: 'from-orange-500 to-amber-600' },
                    'CREDIT_CARD': { icon: '💳', gradient: 'from-purple-500 to-indigo-600' }
                  };
                  
                  return (
                    <div key={type.key} className="relative group">
                      <label className={`flex flex-col p-6 border-2 rounded-2xl cursor-pointer transition-all duration-500 transform group-hover:scale-[1.02] ${
                        isSelected 
                          ? 'border-violet-400 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm shadow-2xl ring-4 ring-violet-100 dark:ring-violet-800 scale-[1.02]' 
                          : 'border-gray-200 dark:border-gray-600 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm hover:border-violet-300 dark:hover:border-violet-500 hover:shadow-xl hover:bg-white/90 dark:hover:bg-gray-700/90'
                      }`}>
                        <div className="flex items-start justify-between mb-4">
                          <div className={`w-12 h-12 bg-gradient-to-br ${iconMap[type.key].gradient} rounded-xl flex items-center justify-center text-white shadow-lg flex-shrink-0`}>
                            <span className="text-xl">{iconMap[type.key].icon}</span>
                          </div>
                          <div className="relative">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleTypeToggle(type.key)}
                              className="w-6 h-6 text-violet-600 dark:text-violet-400 border-2 border-gray-300 dark:border-gray-500 rounded-lg focus:ring-violet-500 dark:focus:ring-violet-400 focus:ring-offset-2 dark:focus:ring-offset-gray-800 bg-white dark:bg-gray-700 shadow-sm"
                            />
                            {isSelected && (
                              <div className="absolute -top-1 -right-1 w-4 h-4 bg-violet-500 dark:bg-violet-400 rounded-full flex items-center justify-center">
                                <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex-1 text-left">
                          <h4 className="font-bold text-gray-900 dark:text-white mb-2 text-lg group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors">
                            {type.label}
                          </h4>
                          <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed mb-3">
                            {type.description}
                          </p>
                          {isSelected && (
                            <div className="flex items-center text-xs text-violet-600 dark:text-violet-400 font-medium">
                              <svg className="h-3 w-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                              Selected for scanning
                            </div>
                          )}
                        </div>
                      </label>
                    </div>
                  );
                })}
              </div>
              
              {/* Selection Summary */}
              <div className="mt-8 flex items-center justify-between p-4 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-xl border border-violet-200 dark:border-violet-700">
                <div className="flex items-center space-x-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${
                    selectedTypes.length > 0 
                      ? 'bg-gradient-to-br from-violet-500 to-purple-600 text-white' 
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500'
                  }`}>
                    <span className="font-bold">{selectedTypes.length}</span>
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {selectedTypes.length} {selectedTypes.length === 1 ? 'Type' : 'Types'} Selected
                    </p>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {selectedTypes.length === 0 
                        ? 'Select at least one PII type to continue' 
                        : `Scanning for: ${selectedTypes.join(', ')}`
                      }
                    </p>
                  </div>
                </div>
                {selectedTypes.length === 0 && (
                  <div className="flex items-center text-amber-600 dark:text-amber-400">
                    <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-sm font-medium">Required</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Enhanced De-identification Method Section with Premium Design */}
          <div className="space-y-6">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 bg-gradient-to-br from-orange-500 via-amber-500 to-yellow-600 rounded-2xl flex items-center justify-center text-white shadow-xl">
                  <span className="text-xl">🛡️</span>
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-white">De-identification Method</h2>
                  <p className="text-gray-600 dark:text-gray-400 text-sm">Select protection strategy for detected PII</p>
                </div>
              </div>
              <div className="hidden md:flex items-center space-x-2 text-sm text-gray-500 dark:text-gray-400">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Step 3 of 3
              </div>
            </div>
            
            <div className="bg-gradient-to-br from-orange-50/80 via-amber-50/60 to-yellow-50/80 dark:from-orange-900/20 dark:via-amber-900/15 dark:to-yellow-900/20 backdrop-blur-sm p-8 rounded-2xl border border-orange-200 dark:border-orange-700 shadow-lg">
              <div className="flex items-start space-x-4 mb-8">
                <div className="w-8 h-8 bg-gradient-to-br from-orange-500 to-amber-600 rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-lg">
                  <span className="text-lg">⚡</span>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white mb-2">Unified Protection Strategy</h3>
                  <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                    Choose one method that will be consistently applied to all selected PII types. This ensures uniform 
                    data protection standards across your entire dataset for compliance and security.
                  </p>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {deidOptions.map((option, index) => {
                  const isSelected = selectedMethod === option.key;
                  const methodConfig = {
                    'anonymize': { 
                      icon: '🎭', 
                      gradient: 'from-blue-500 to-cyan-600',
                      ring: 'ring-blue-100 dark:ring-blue-800 border-blue-400',
                      bg: 'bg-blue-50 dark:bg-blue-900/20',
                      examples: ['john@email.com → j***@***.com', '+91-9876543210 → +91-98******10', 'ABCDE1234F → AB***34*F']
                    },
                    'pseudonymize': { 
                      icon: '🔐', 
                      gradient: 'from-purple-500 to-indigo-600',
                      ring: 'ring-purple-100 dark:ring-purple-800 border-purple-400',
                      bg: 'bg-purple-50 dark:bg-purple-900/20',
                      examples: ['john@email.com → a1b2c3d4', '+91-9876543210 → e5f6g7h8', 'ABCDE1234F → x9y0z1a2']
                    }
                  };
                  
                  const config = methodConfig[option.key];
                  
                  return (
                    <div key={option.key} className="relative group">
                      <label className={`flex flex-col cursor-pointer p-8 border-2 rounded-2xl transition-all duration-500 transform group-hover:scale-[1.02] ${
                        isSelected 
                          ? `${config.ring} bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm shadow-2xl ring-4 scale-[1.02]` 
                          : 'border-gray-200 dark:border-gray-600 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm hover:border-orange-300 dark:hover:border-orange-500 hover:shadow-xl hover:bg-white/90 dark:hover:bg-gray-700/90'
                      }`}>
                        {/* Header */}
                        <div className="flex items-center justify-between mb-6">
                          <div className={`w-14 h-14 bg-gradient-to-br ${config.gradient} rounded-2xl flex items-center justify-center text-white shadow-xl flex-shrink-0`}>
                            <span className="text-2xl">{config.icon}</span>
                          </div>
                          <div className="relative">
                            <input
                              type="radio"
                              name="global-method"
                              value={option.key}
                              checked={isSelected}
                              onChange={() => setSelectedMethod(option.key)}
                              className="w-6 h-6 text-orange-600 dark:text-orange-400 border-2 border-gray-300 dark:border-gray-500 focus:ring-orange-500 dark:focus:ring-orange-400 focus:ring-offset-2 dark:focus:ring-offset-gray-800 bg-white dark:bg-gray-700 shadow-sm"
                            />
                            {isSelected && (
                              <div className="absolute -top-1 -right-1 w-4 h-4 bg-orange-500 dark:bg-orange-400 rounded-full flex items-center justify-center">
                                <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                              </div>
                            )}
                          </div>
                        </div>
                        
                        {/* Content */}
                        <div className="flex-1 text-left space-y-4">
                          <div>
                            <h4 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 group-hover:text-orange-700 dark:group-hover:text-orange-300 transition-colors">
                              {option.label}
                            </h4>
                            <p className="text-gray-600 dark:text-gray-300 leading-relaxed text-base">
                              {option.description}
                            </p>
                          </div>
                          
                          {/* Examples */}
                          <div className={`p-4 ${config.bg} rounded-xl border border-gray-200 dark:border-gray-600`}>
                            <h5 className="font-semibold text-gray-900 dark:text-white mb-3 flex items-center">
                              <svg className="h-4 w-4 mr-2 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              Examples:
                            </h5>
                            <div className="space-y-2">
                              {config.examples.map((example, i) => (
                                <div key={i} className="text-sm font-mono text-gray-700 dark:text-gray-300 bg-white/60 dark:bg-gray-800/60 px-3 py-2 rounded-lg">
                                  {example}
                                </div>
                              ))}
                            </div>
                          </div>
                          
                          {isSelected && (
                            <div className="flex items-center text-orange-600 dark:text-orange-400 font-medium">
                              <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                              Selected for all PII types
                            </div>
                          )}
                        </div>
                      </label>
                    </div>
                  );
                })}
              </div>
              
              {/* Method Summary */}
              <div className="mt-8 p-6 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-xl border border-orange-200 dark:border-orange-700">
                <div className="flex items-center space-x-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-amber-600 rounded-xl flex items-center justify-center text-white shadow-lg">
                    <span className="text-xl">{selectedMethod === 'anonymize' ? '🎭' : '🔐'}</span>
                  </div>
                  <div className="flex-1">
                    <h4 className="font-bold text-gray-900 dark:text-white text-lg mb-1">
                      {selectedMethod === 'anonymize' ? 'Anonymization' : 'Pseudonymization'} Selected
                    </h4>
                    <p className="text-gray-600 dark:text-gray-300">
                      This method will be applied to all detected PII in your dataset, ensuring consistent protection standards.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Enhanced Error Message with Modern Design */}
          {error && (
            <div className="bg-gradient-to-r from-red-50/80 via-pink-50/60 to-rose-50/80 dark:from-red-900/20 dark:via-pink-900/15 dark:to-rose-900/20 backdrop-blur-sm border-2 border-red-200 dark:border-red-700 rounded-2xl p-8 shadow-2xl">
              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 bg-gradient-to-br from-red-500 to-pink-600 rounded-2xl flex items-center justify-center text-white text-xl flex-shrink-0 shadow-lg">
                  ⚠️
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-red-800 dark:text-red-300 mb-2">Upload Error</h3>
                  <p className="text-red-700 dark:text-red-400 text-base leading-relaxed">{error}</p>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="mt-4 inline-flex items-center text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 transition-colors"
                  >
                    <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Enhanced Status Summary with Modern Glass Effect */}
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-gray-50/80 via-blue-50/60 to-indigo-50/80 dark:from-gray-800/80 dark:via-gray-750/60 dark:to-gray-700/80 backdrop-blur-sm p-6 rounded-2xl border border-gray-200 dark:border-gray-600 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-6">
                  <div className={`flex items-center space-x-3 transition-all duration-300 ${file ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'}`}>
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-sm ${file ? 'bg-emerald-100 dark:bg-emerald-900/30' : 'bg-gray-100 dark:bg-gray-700'}`}>
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                              d={file ? "M5 13l4 4L19 7" : "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"} />
                      </svg>
                    </div>
                    <div>
                      <div className="font-semibold">File Upload</div>
                      <div className="text-sm opacity-80">{file ? file.name : 'No file selected'}</div>
                    </div>
                  </div>
                  <div className={`flex items-center space-x-3 transition-all duration-300 ${selectedTypes.length > 0 ? 'text-violet-700 dark:text-violet-400' : 'text-gray-500 dark:text-gray-400'}`}>
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-sm ${selectedTypes.length > 0 ? 'bg-violet-100 dark:bg-violet-900/30' : 'bg-gray-100 dark:bg-gray-700'}`}>
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                              d={selectedTypes.length > 0 ? "M5 13l4 4L19 7" : "M6 18L18 6M6 6l12 12"} />
                      </svg>
                    </div>
                    <div>
                      <div className="font-semibold">PII Types</div>
                      <div className="text-sm opacity-80">{selectedTypes.length} selected</div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 text-orange-700 dark:text-orange-400">
                    <div className="w-8 h-8 bg-orange-100 dark:bg-orange-900/30 rounded-xl flex items-center justify-center shadow-sm">
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <div>
                      <div className="font-semibold">Method</div>
                      <div className="text-sm opacity-80 capitalize">{selectedMethod}</div>
                    </div>
                  </div>
                </div>
                <div className={`px-6 py-3 rounded-xl font-bold shadow-lg transition-all duration-300 ${
                  file && selectedTypes.length > 0 && isValidFileType(file)
                    ? 'bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-emerald-200 dark:shadow-emerald-900/30'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
                }`}>
                  {file && selectedTypes.length > 0 && isValidFileType(file) ? '🚀 Ready to Scan' : '⚙️ Setup Required'}
                </div>
              </div>
            </div>
            
            {/* Premium Submit Button */}
            <button
              type="submit"
              disabled={!file || selectedTypes.length === 0 || uploading || !isValidFileType(file)}
              className={`w-full py-6 px-10 rounded-2xl font-bold text-xl transition-all duration-500 transform focus:outline-none focus:ring-4 focus:ring-offset-4 dark:focus:ring-offset-gray-800 shadow-xl ${
                !file || selectedTypes.length === 0 || uploading || !isValidFileType(file)
                  ? 'bg-gradient-to-r from-gray-300 to-gray-400 dark:from-gray-600 dark:to-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed shadow-gray-200 dark:shadow-gray-800'
                  : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 dark:from-blue-700 dark:via-indigo-700 dark:to-purple-700 text-white hover:from-blue-700 hover:via-indigo-700 hover:to-purple-700 dark:hover:from-blue-800 dark:hover:via-indigo-800 dark:hover:to-purple-800 hover:shadow-2xl hover:scale-[1.02] focus:ring-blue-500 dark:focus:ring-blue-400 active:scale-[0.98] shadow-blue-200 dark:shadow-blue-900/30'
              }`}
            >
              {uploading ? (
                <div className="flex items-center justify-center space-x-4">
                  <div className="relative">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white"></div>
                    <div className="absolute inset-0 animate-ping rounded-full h-8 w-8 border border-white opacity-20"></div>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-lg">Processing your file...</span>
                    <span className="text-sm opacity-80">Analyzing for PII patterns</span>
                  </div>
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-white rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-white rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                    <div className="w-2 h-2 bg-white rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center space-x-4">
                  <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <div className="flex flex-col text-center">
                    <span className="text-xl">Start PII Analysis</span>
                    <span className="text-sm opacity-90">Secure • Fast • Accurate</span>
                  </div>
                  <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </div>
              )}
            </button>
          </div>
        </form>
        </div>
        
        {/* Enhanced Footer with Features Info */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700 overflow-hidden">
          <div className="px-8 py-6 bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-center">
              <div className="space-y-2">
                <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center text-white mx-auto shadow-lg">
                  🔍
                </div>
                <h3 className="font-bold text-gray-900 dark:text-white">Advanced Detection</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">AI-powered PII detection with high accuracy and confidence scoring</p>
              </div>
              <div className="space-y-2">
                <div className="w-12 h-12 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center text-white mx-auto shadow-lg">
                  🛡️
                </div>
                <h3 className="font-bold text-gray-900 dark:text-white">Secure Processing</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">Your data is processed securely with automatic cleanup after analysis</p>
              </div>
              <div className="space-y-2">
                <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-pink-600 rounded-full flex items-center justify-center text-white mx-auto shadow-lg">
                  📊
                </div>
                <h3 className="font-bold text-gray-900 dark:text-white">Comprehensive Reports</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">Detailed analytics and downloadable PDF reports with full insights</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UploadPage;

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import ThemeToggle from '../components/ThemeToggle';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';

const AnalysisPage = () => {
  const { jobId } = useParams();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedTypes, setSelectedTypes] = useState([]);

  // Fixed confidence threshold (same as Results page - no user control)
  const confidenceThreshold = 0.7;

  // Fetch result data
  useEffect(() => {
    const fetchResult = async () => {
      if (!jobId) return;
      
      try {
        setLoading(true);
        setError(null);
        const response = await apiClient.getJobStatus(jobId);
        
        if (response.status === 'failed') {
          setError(response.errorMessage || response.error || 'Job failed');
          return;
        }
        
        if (response.status === 'pending' || response.status === 'processing') {
          setTimeout(fetchResult, 2000);
          return;
        }
        
        if (response.jobId || response.fileName) {
          setResult(response);
        }
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to fetch results');
      } finally {
        setLoading(false);
      }
    };

    fetchResult();
  }, [jobId]);

  // Derive selected types from result options
  useEffect(() => {
    if (result?.piiMatches) {
      // Get unique types from matches
      const types = [...new Set(result.piiMatches.map(match => match.type))];
      setSelectedTypes(types);
    }
  }, [result]);

  // Compute TP/FP by type with confidence filtering and validation
  const computeTpFpByType = useMemo(() => {
    const analysis = {
      byType: {},
      overall: { TP: 0, FP: 0 }
    };

    // Initialize analysis for selected types
    selectedTypes.forEach(type => {
      analysis.byType[type] = { TP: 0, FP: 0 };
    });

    if (!result?.piiMatches) return analysis;

    result.piiMatches.forEach(match => {
      const type = match.type;
      if (!selectedTypes.includes(type)) return;

      // Use ONLY the validationStatus from the backend (same as Results page)
      const isValidated = match.validationStatus === 'TP';
      
      if (isValidated) {
        analysis.byType[type].TP++;
        analysis.overall.TP++;
      } else {
        analysis.byType[type].FP++;
        analysis.overall.FP++;
      }
    });

    return analysis;
  }, [result, selectedTypes]); // Removed confidenceThreshold since it's now constant

  // Helper functions (same as Results page)
  const tpFpRates = (counts) => {
    const total = counts.TP + counts.FP;
    if (total === 0) return { tpRate: 0, fpRate: 0 };
    return { tpRate: counts.TP / total, fpRate: counts.FP / total };
  };

  const computeConfidenceStats = (matches) => {
    const confidences = matches.map((m) => m.confidence || 0).sort((a, b) => a - b);
    if (confidences.length === 0) return { mean: 0, median: 0, p90: 0 };
    
    const mean = confidences.reduce((sum, conf) => sum + conf, 0) / confidences.length;
    const median = confidences[Math.floor(confidences.length / 2)];
    const p90 = confidences[Math.floor(confidences.length * 0.9)];
    return { mean, median, p90 };
  };

  const calculateAccuracyScore = (matches) => {
    if (!matches || matches.length === 0) return 0;
    const tpCount = matches.filter(match => match.validationStatus === 'TP').length;
    return (tpCount / matches.length) * 100;
  };

  const calculatePrecision = (matches) => {
    if (!matches || matches.length === 0) return 0;
    const tpCount = matches.filter(match => match.validationStatus === 'TP').length;
    const fpCount = matches.filter(match => match.validationStatus === 'FP').length;
    const totalPositives = tpCount + fpCount;
    if (totalPositives === 0) return 0;
    return (tpCount / totalPositives) * 100;
  };

  const calculateRecall = (matches) => {
    if (!matches || matches.length === 0) return 0;
    // Note: True recall = TP / (TP + FN) requires ground truth data.
    // Since we don't have FN data (undetected PII), this approximates
    // recall as detection efficiency: TP / Total Detections
    // This is technically the same as accuracy in our current context.
    const tpCount = matches.filter(match => match.validationStatus === 'TP').length;
    const totalDetections = matches.length;
    if (totalDetections === 0) return 0;
    return (tpCount / totalDetections) * 100;
  };

  const calculateF1Score = (matches) => {
    if (!matches || matches.length === 0) return 0;
    // F1-score is the harmonic mean of precision and recall
    const precision = calculatePrecision(matches) / 100; // Convert to decimal
    const recall = calculateRecall(matches) / 100; // Convert to decimal
    if (precision + recall === 0) return 0;
    return (2 * (precision * recall) / (precision + recall)) * 100; // Convert back to percentage
  };

  // Bucket confidence histogram for accepted TP only
  const bucketConfidenceTpOnly = useMemo(() => {
    if (!result?.piiMatches) return {};

    const buckets = {};
    const bucketRanges = [
      { min: 0, max: 0.2, label: '0-0.2' },
      { min: 0.2, max: 0.4, label: '0.2-0.4' },
      { min: 0.4, max: 0.6, label: '0.4-0.6' },
      { min: 0.6, max: 0.8, label: '0.6-0.8' },
      { min: 0.8, max: 1.0, label: '0.8-1.0' }
    ];

    // Initialize buckets for selected types
    selectedTypes.forEach(type => {
      buckets[type] = new Array(5).fill(0);
    });

    result.piiMatches.forEach(match => {
      const type = match.type;
      if (!selectedTypes.includes(type)) return;

      // Only include TP matches (same as Results page logic)
      const isValidated = match.validationStatus === 'TP';

      if (isValidated) {
        const confidence = match.confidence;
        const bucketIndex = bucketRanges.findIndex(
          range => confidence >= range.min && confidence < range.max
        );
        if (bucketIndex !== -1 && buckets[type]) {
          buckets[type][bucketIndex]++;
        }
      }
    });

    return buckets;
  }, [result, selectedTypes]); // Removed confidenceThreshold since it's now constant

  // Chart data preparation
  const stackedBarData = useMemo(() => {
    return selectedTypes.map(type => ({
      type,
      TP: computeTpFpByType.byType[type]?.TP || 0,
      FP: computeTpFpByType.byType[type]?.FP || 0
    }));
  }, [selectedTypes, computeTpFpByType]);

  const pieData = useMemo(() => [
    { name: 'True Positive', value: computeTpFpByType.overall.TP, color: '#10b981' },
    { name: 'False Positive', value: computeTpFpByType.overall.FP, color: '#6366f1' }
  ], [computeTpFpByType]);

  const histogramData = useMemo(() => {
    const ranges = ['0-0.2', '0.2-0.4', '0.4-0.6', '0.6-0.8', '0.8-1.0'];
    return ranges.map((range, index) => {
      const dataPoint = { range };
      selectedTypes.forEach(type => {
        dataPoint[type] = bucketConfidenceTpOnly[type]?.[index] || 0;
      });
      return dataPoint;
    });
  }, [selectedTypes, bucketConfidenceTpOnly]);

  const toggleType = (type) => {
    setSelectedTypes(prev => 
      prev.includes(type) 
        ? prev.filter(t => t !== type)
        : [...prev, type]
    );
  };

  // Calculate metrics for display
  const overallRates = tpFpRates(computeTpFpByType.overall);
  const confidenceStats = computeConfidenceStats(result?.piiMatches || []);
  const accuracyScore = calculateAccuracyScore(result?.piiMatches || []);
  const precisionScore = calculatePrecision(result?.piiMatches || []);
  const recallScore = calculateRecall(result?.piiMatches || []);
  const f1Score = calculateF1Score(result?.piiMatches || []);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto py-8 px-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 border border-gray-100 dark:border-gray-700 hover:shadow-xl transition-all duration-300">
          <div className="flex flex-col items-center justify-center space-y-6">
            {/* Enhanced loading spinner */}
            <div className="relative">
              <div className="animate-spin rounded-full h-16 w-16 border-4 border-gray-200"></div>
              <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-500 border-t-transparent absolute top-0 left-0"></div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-6 h-6 bg-blue-100 dark:bg-blue-800 rounded-full animate-pulse"></div>
              </div>
            </div>
            {/* Professional loading message */}
            <div className="text-center space-y-3">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white animate-pulse">Analyzing Data...</h2>
              <p className="text-gray-600 dark:text-gray-300 max-w-md mx-auto leading-relaxed">
                Running advanced PII detection analytics and computing statistical metrics. 
                This comprehensive analysis provides detailed insights into your data.
              </p>
              <div className="flex justify-center space-x-2 mt-4">
                <div className="w-2 h-2 bg-blue-500 dark:bg-blue-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-blue-500 dark:bg-blue-400 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                <div className="w-2 h-2 bg-blue-500 dark:bg-blue-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-6xl mx-auto py-8 px-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 border border-red-100 dark:border-red-800 hover:shadow-xl transition-all duration-300">
          <div className="text-center">
            <div className="text-red-600 dark:text-red-400 mb-6">
              <svg className="mx-auto h-16 w-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-3">Error Loading Analysis</h2>
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6 max-w-md mx-auto">
              <p className="text-red-700 dark:text-red-300 text-sm leading-relaxed">{error}</p>
            </div>
            <div className="flex justify-center space-x-3">
              <Link
                to={`/results/${jobId}`}
                className="inline-flex items-center px-6 py-3 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200 shadow-sm hover:shadow-md"
              >
                <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Back to Results
              </Link>
              <Link
                to="/"
                className="inline-flex items-center px-6 py-3 border border-transparent text-sm font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700 transition-colors duration-200 shadow-sm hover:shadow-md"
              >
                <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H5a2 2 0 00-2-2z" />
                </svg>
                Try New Upload
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="max-w-6xl mx-auto py-8 px-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 border border-gray-100 dark:border-gray-700">
          <div className="text-center text-gray-500 dark:text-gray-400">
            <p>No analysis data found.</p>
          </div>
        </div>
      </div>
    );
  }

  const allTypes = [...new Set(result.piiMatches?.map(m => m.type) || [])];

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 space-y-6">
      {/* Enhanced Header with better visual hierarchy */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 hover:shadow-xl transition-all duration-300">
        <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-600 bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700">
          <div className="flex justify-between items-start">
            <div className="space-y-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                  📊
                </div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white">PII Detection Analysis</h1>
              </div>
              <p className="text-gray-600 dark:text-gray-300 flex items-center space-x-2">
                <svg className="h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Job ID: <span className="font-mono text-sm font-semibold bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded">{result.jobId}</span></span>
              </p>
            </div>
            <div className="flex space-x-3">
              <ThemeToggle />
              <Link
                to={`/results/${jobId}`}
                className="group inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-all duration-200 shadow-sm hover:shadow-md"
              >
                <svg className="h-4 w-4 mr-2 group-hover:-translate-x-1 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Back to Results
              </Link>
            </div>
          </div>
        </div>

        {/* Enhanced Controls with better UX */}
        <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-600 space-y-4">
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <svg className="h-5 w-5 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a.997.997 0 01-1.414 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">PII Types</label>
              <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded-full">
                {selectedTypes.length} of {allTypes.length} selected
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {allTypes.map(type => (
                <button
                  key={type}
                  onClick={() => toggleType(type)}
                  className={`group px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 transform hover:scale-105 shadow-sm ${
                    selectedTypes.includes(type)
                      ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white shadow-md hover:shadow-lg'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 border border-gray-300 dark:border-gray-600'
                  }`}
                >
                  <span className="relative z-10">{type}</span>
                  {selectedTypes.includes(type) && (
                    <div className="absolute inset-0 bg-blue-500 dark:bg-blue-600 bg-opacity-20 dark:bg-opacity-30 rounded-lg animate-pulse"></div>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Enhanced KPI Cards - Single row layout with improved visual design */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7 gap-4">
          <div className="group bg-gradient-to-br from-green-50 to-emerald-100 dark:from-green-900/20 dark:to-emerald-900/20 p-4 rounded-lg border border-green-200 dark:border-green-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-green-700 dark:text-green-400">{computeTpFpByType.overall.TP}</div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Overall TP</div>
              </div>
              <div className="w-8 h-8 bg-green-500 dark:bg-green-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                ✓
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-red-50 to-rose-100 dark:from-red-900/20 dark:to-rose-900/20 p-4 rounded-lg border border-red-200 dark:border-red-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-red-700 dark:text-red-400">{computeTpFpByType.overall.FP}</div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Overall FP</div>
              </div>
              <div className="w-8 h-8 bg-red-500 dark:bg-red-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                ✗
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-blue-50 to-sky-100 dark:from-blue-900/20 dark:to-sky-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-400">
                  {(overallRates.tpRate * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">TP Rate</div>
              </div>
              <div className="w-8 h-8 bg-blue-500 dark:bg-blue-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                📈
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-purple-50 to-violet-100 dark:from-purple-900/20 dark:to-violet-900/20 p-4 rounded-lg border border-purple-200 dark:border-purple-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-purple-700 dark:text-purple-400">
                  {(overallRates.fpRate * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">FP Rate</div>
              </div>
              <div className="w-8 h-8 bg-purple-500 dark:bg-purple-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                📉
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-orange-50 to-amber-100 dark:from-orange-900/20 dark:to-amber-900/20 p-4 rounded-lg border border-orange-200 dark:border-orange-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-orange-700 dark:text-orange-400">
                  {accuracyScore.toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Accuracy</div>
              </div>
              <div className="w-8 h-8 bg-orange-500 dark:bg-orange-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                🎯
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-indigo-50 to-blue-100 dark:from-indigo-900/20 dark:to-blue-900/20 p-4 rounded-lg border border-indigo-200 dark:border-indigo-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-indigo-700 dark:text-indigo-400">
                  {confidenceStats.mean.toFixed(3)}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Avg Confidence</div>
              </div>
              <div className="w-8 h-8 bg-indigo-500 dark:bg-indigo-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                📊
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-yellow-50 to-amber-100 dark:from-yellow-900/20 dark:to-amber-900/20 p-4 rounded-lg border border-yellow-200 dark:border-yellow-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-yellow-700 dark:text-yellow-400">
                  {precisionScore.toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Precision</div>
              </div>
              <div className="w-8 h-8 bg-yellow-500 dark:bg-yellow-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                🎯
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-teal-50 to-emerald-100 dark:from-teal-900/20 dark:to-emerald-900/20 p-4 rounded-lg border border-teal-200 dark:border-teal-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1" title="Recall Approximation: TP / Total Detections (Note: True recall requires ground truth data with False Negatives)">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-teal-700 dark:text-teal-400">
                  {recallScore.toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">Recall*</div>
              </div>
              <div className="w-8 h-8 bg-teal-500 dark:bg-teal-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                🔍
              </div>
            </div>
          </div>
          <div className="group bg-gradient-to-br from-pink-50 to-rose-100 dark:from-pink-900/20 dark:to-rose-900/20 p-4 rounded-lg border border-pink-200 dark:border-pink-800 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1" title="F1-Score: Harmonic mean of precision and recall, balancing both metrics">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-pink-700 dark:text-pink-400">
                  {f1Score.toFixed(1)}%
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-300 font-medium">F1-Score</div>
              </div>
              <div className="w-8 h-8 bg-pink-500 dark:bg-pink-600 rounded-lg flex items-center justify-center text-white group-hover:scale-110 transition-transform duration-300">
                ⚖️
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      {selectedTypes.length > 0 && (
        <>
          {/* Enhanced Stacked Bar Chart with improved styling */}
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 p-6 hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                  📊
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">TP/FP Distribution by Type</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Comparative analysis across PII categories</p>
                </div>
              </div>
              <div className="flex items-center space-x-2 text-sm text-gray-500">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                <span>TP</span>
                <div className="w-3 h-3 bg-indigo-500 rounded-full ml-3"></div>
                <span>FP</span>
              </div>
            </div>
            <div className="h-80 bg-gradient-to-br from-gray-50 via-blue-50 to-indigo-50 dark:from-gray-800 dark:via-gray-700 dark:to-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-600 shadow-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart 
                  data={stackedBarData}
                  margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid 
                    strokeDasharray="3 6" 
                    stroke="#e2e8f0" 
                    opacity={0.7}
                    horizontal={true}
                    vertical={false}
                  />
                  <XAxis 
                    dataKey="type" 
                    tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                    axisLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                    tickLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                  />
                  <YAxis 
                    tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                    axisLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                    tickLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                  />
                  <Tooltip 
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '2px solid #e2e8f0',
                      borderRadius: '12px',
                      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                      fontSize: '14px',
                      fontWeight: 500
                    }}
                    labelStyle={{ color: '#1f2937', fontWeight: 700, marginBottom: '8px' }}
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)', radius: 4 }}
                    formatter={(value, name) => [
                      <span style={{ color: name === 'True Positive' ? '#10b981' : '#6366f1', fontWeight: 600 }}>
                        {value} matches
                      </span>,
                      name
                    ]}
                  />
                  <Bar 
                    dataKey="TP" 
                    stackId="a" 
                    fill="url(#greenGradient)" 
                    name="True Positive"
                    radius={[0, 0, 4, 4]}
                    stroke="#059669"
                    strokeWidth={2}
                  />
                  <Bar 
                    dataKey="FP" 
                    stackId="a" 
                    fill="url(#indigoGradient)" 
                    name="False Positive"
                    radius={[4, 4, 0, 0]}
                    stroke="#4f46e5"
                    strokeWidth={2}
                  />
                  <defs>
                    <linearGradient id="greenGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#10b981" />
                    </linearGradient>
                    <linearGradient id="indigoGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#818cf8" />
                      <stop offset="100%" stopColor="#6366f1" />
                    </linearGradient>
                  </defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Enhanced Pie Chart with improved styling */}
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 p-6 hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                  🥧
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">Overall TP/FP Distribution</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Total breakdown of detection accuracy</p>
                </div>
              </div>
              <div className="text-sm text-gray-500 bg-gray-50 px-3 py-2 rounded-lg">
                {computeTpFpByType.overall.TP + computeTpFpByType.overall.FP} total matches
              </div>
            </div>
            <div className="h-80 bg-gradient-to-br from-gray-50 via-green-50 to-emerald-50 dark:from-gray-800 dark:via-gray-700 dark:to-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-600 shadow-inner">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    innerRadius={50}
                    dataKey="value"
                    label={({ name, value, percent }) => `${name}: ${value} (${((percent || 0) * 100).toFixed(1)}%)`}
                    labelLine={false}
                    animationBegin={0}
                    animationDuration={1500}
                    stroke="#ffffff"
                    strokeWidth={4}
                  >
                    {pieData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={entry.color}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '2px solid #e2e8f0',
                      borderRadius: '12px',
                      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                      fontSize: '14px',
                      fontWeight: 500
                    }}
                    formatter={(value, name) => [
                      <span style={{ color: name === 'True Positives' ? '#10b981' : '#6366f1', fontWeight: 600 }}>
                        {value} matches
                      </span>,
                      name
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Enhanced Confidence Histogram with improved styling */}
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 p-6 hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-violet-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                  📈
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">Confidence Distribution (True Positives Only)</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Analysis of confidence scores for validated matches</p>
                </div>
              </div>
              <div className="text-sm text-gray-500 bg-gray-50 px-3 py-2 rounded-lg">
                {computeTpFpByType.overall.TP} TP matches
              </div>
            </div>
            <div className="h-80 bg-gradient-to-br from-gray-50 via-purple-50 to-violet-50 dark:from-gray-800 dark:via-gray-700 dark:to-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-600 shadow-inner">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart 
                  data={histogramData}
                  margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid 
                    strokeDasharray="3 6" 
                    stroke="#e2e8f0" 
                    opacity={0.7}
                    horizontal={true}
                    vertical={false}
                  />
                  <XAxis 
                    dataKey="range" 
                    tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                    axisLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                    tickLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                  />
                  <YAxis 
                    tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                    axisLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                    tickLine={{ stroke: '#cbd5e1', strokeWidth: 2 }}
                  />
                  <Tooltip 
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '2px solid #e2e8f0',
                      borderRadius: '12px',
                      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                      fontSize: '14px',
                      fontWeight: 500
                    }}
                    labelStyle={{ color: '#1f2937', fontWeight: 700, marginBottom: '8px' }}
                    cursor={{ fill: 'rgba(139, 92, 246, 0.08)', radius: 4 }}
                    formatter={(value, name) => [
                      <span style={{ 
                        color: `hsl(${(selectedTypes.indexOf(name) * 137.5) % 360}, 65%, 45%)`, 
                        fontWeight: 600 
                      }}>
                        {value} matches
                      </span>,
                      `${name} Type`
                    ]}
                  />
                  {selectedTypes.map((type, index) => {
                    const hue = (index * 137.5) % 360;
                    return (
                      <Bar 
                        key={type}
                        dataKey={type}
                        fill={`url(#gradient${index})`}
                        radius={[6, 6, 0, 0]}
                        animationBegin={index * 300}
                        animationDuration={1200}
                        stroke={`hsl(${hue}, 65%, 45%)`}
                        strokeWidth={2}
                      />
                    );
                  })}
                  <defs>
                    {selectedTypes.map((_, index) => {
                      const hue = (index * 137.5) % 360;
                      return (
                        <linearGradient key={`gradient${index}`} id={`gradient${index}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={`hsl(${hue}, 65%, 65%)`} />
                          <stop offset="100%" stopColor={`hsl(${hue}, 65%, 55%)`} />
                        </linearGradient>
                      );
                    })}
                  </defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {selectedTypes.length === 0 && (
        <div className="bg-gradient-to-br from-yellow-50 to-amber-50 dark:from-yellow-900/20 dark:to-amber-900/20 border-2 border-yellow-200 dark:border-yellow-800 rounded-xl p-8 text-center shadow-lg hover:shadow-xl transition-all duration-300">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 bg-gradient-to-br from-yellow-400 to-amber-500 rounded-full flex items-center justify-center text-white text-2xl shadow-lg">
              🏷️
            </div>
          </div>
          <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-3">No PII Types Selected</h3>
          <p className="text-gray-600 dark:text-gray-300 mb-6 max-w-md mx-auto leading-relaxed">
            Please select at least one PII type from the filter above to view detailed analysis charts and metrics.
          </p>
          <div className="flex justify-center">
            <div className="px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-lg shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-105 cursor-pointer">
              Select PII Types Above ↑
            </div>
          </div>
        </div>
      )}

      {/* Metrics Explanation */}
      <div className="bg-gradient-to-br from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
          <span className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center text-white text-xs mr-2">ℹ️</span>
          Metrics Explanation
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-gray-700 dark:text-gray-300">
          <div>
            <strong>Precision:</strong> TP / (TP + FP) - How many detected items are actually PII
          </div>
          <div>
            <strong>Recall*:</strong> TP / Total Detections - Detection efficiency (approximation)
          </div>
          <div>
            <strong>F1-Score:</strong> Harmonic mean of precision and recall
          </div>
          <div className="md:col-span-2 text-xs text-gray-500 dark:text-gray-400 mt-2 italic">
            *Note: True recall requires ground truth data with False Negatives (undetected PII), which is not available in this validation-based system.
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalysisPage;

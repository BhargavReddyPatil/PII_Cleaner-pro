import React, { useState } from 'react';

const MatchTable = ({ matches, onSaveEdits, loading = false }) => {
  const [editingMatches, setEditingMatches] = useState({});
  const [pendingEdits, setPendingEdits] = useState([]);
  const [saving, setSaving] = useState(false);

  const handleEditChange = (matchId, newValue) => {
    setEditingMatches(prev => ({
      ...prev,
      [matchId]: newValue
    }));

    // Update pending edits
    setPendingEdits(prev => {
      const filtered = prev.filter(edit => edit.id !== matchId);
      if (newValue.trim()) {
        return [...filtered, { id: matchId, newDeidentifiedValue: newValue }];
      }
      return filtered;
    });
  };

  const handleSaveEdits = async () => {
    if (pendingEdits.length === 0) return;

    setSaving(true);
    try {
      await onSaveEdits(pendingEdits);
      setEditingMatches({});
      setPendingEdits([]);
    } catch (error) {
      console.error('Failed to save edits:', error);
    } finally {
      setSaving(false);
    }
  };

  const getConfidenceColor = (confidence) => {
    if (confidence >= 0.9) return 'text-green-600 bg-green-50';
    if (confidence >= 0.7) return 'text-yellow-600 bg-yellow-50';
    return 'text-red-600 bg-red-50';
  };

  if (loading) {
    return (
      <div className="bg-white shadow rounded-lg p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/4"></div>
          <div className="space-y-2">
            <div className="h-4 bg-gray-200 rounded"></div>
            <div className="h-4 bg-gray-200 rounded"></div>
            <div className="h-4 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (matches.length === 0) {
    return (
      <div className="bg-white shadow rounded-lg p-6 text-center">
        <p className="text-gray-500">No PII matches found in this file.</p>
      </div>
    );
  }

  return (
    <div className="bg-white shadow rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900">PII Matches ({matches.length})</h3>
        {pendingEdits.length > 0 && (
          <button
            onClick={handleSaveEdits}
            disabled={saving}
            className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50"
          >
            {saving ? 'Saving...' : `Save ${pendingEdits.length} Edit${pendingEdits.length === 1 ? '' : 's'}`}
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Type
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Original
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                De-identified
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Confidence
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Location
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Context
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {matches.map((match) => (
              <tr key={match.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">
                    {match.type.toUpperCase()}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-mono text-gray-900 bg-gray-50">
                  {match.original}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <input
                    type="text"
                    value={editingMatches[match.id] ?? match.deidentified}
                    onChange={(e) => handleEditChange(match.id, e.target.value)}
                    className="w-full px-3 py-1 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    placeholder="Enter de-identified value"
                  />
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getConfidenceColor(match.confidence)}`}>
                    {(match.confidence * 100).toFixed(1)}%
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {match.columnName && (
                    <div>Column: <span className="font-medium">{match.columnName}</span></div>
                  )}
                  <div>Line: <span className="font-medium">{match.lineNumber}</span></div>
                </td>
                <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">
                  {match.context && (
                    <span className="font-mono text-xs bg-gray-100 px-2 py-1 rounded">
                      {match.context}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {matches.length > 10 && (
        <div className="px-6 py-3 bg-gray-50 border-t text-sm text-gray-500 text-center">
          Showing all {matches.length} matches
        </div>
      )}
    </div>
  );
};

export default MatchTable;

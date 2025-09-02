import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import jsPDF from 'jspdf';
import ThemeToggle from '../components/ThemeToggle';

// Confidence calculation utilities
const calculateConfidence = (match) => {
  const badges = [];
  const validators = [];
  const warnings = [];
  let confidence = 0.0;
  
  // Credit Card validation
  if (match.type === 'CREDIT_CARD') {
    const digits = match.original.replace(/\D/g, '');
    let validationPoints = 0;
    let totalTests = 0;
    
    totalTests++;
    if (digits.length >= 13 && digits.length <= 19) {
      validationPoints++;
    } else {
      warnings.push('Invalid length for credit card');
    }
    
    totalTests++;
    if (luhnCheck(digits)) {
      validationPoints += 3;
      badges.push('Luhn ✓');
      validators.push('Luhn algorithm validated');
    } else {
      if (isCloseToLuhnValid(digits)) {
        validationPoints += 1;
        validators.push('Near-valid Luhn (possible typo)');
      } else {
        validationPoints += 0.3;
        validators.push('Failed Luhn validation');
      }
    }
    
    const maxPoints = totalTests + 3;
    confidence = Math.max(0.2, Math.min(0.95, (validationPoints / maxPoints)));
  }
  
  // Email validation
  else if (match.type === 'EMAIL') {
    let validationPoints = 0;
    let totalTests = 0;
    const email = match.original.toLowerCase();
    
    totalTests++;
    if (email.includes('@') && email.split('@').length === 2) {
      validationPoints++;
    } else {
      warnings.push('Invalid email structure');
    }
    
    if (email.includes('@')) {
      const [local, domain] = email.split('@');
      
      totalTests++;
      if (local && local.length > 0 && local.length <= 64 && /^[a-zA-Z0-9._%+-]+$/.test(local)) {
        validationPoints++;
        validators.push('Valid local part');
      } else {
        warnings.push('Invalid local part');
      }
      
      totalTests++;
      if (domain && domain.includes('.')) {
        const domainParts = domain.split('.');
        if (domainParts.length >= 2 && domainParts.every(part => part.length > 0)) {
          validationPoints++;
          validators.push('Valid domain structure');
          
          totalTests++;
          const tld = domainParts[domainParts.length - 1];
          if (tld.length >= 2 && tld.length <= 6 && /^[a-z]+$/.test(tld)) {
            validationPoints += 2;
            badges.push('TLD ✓');
            validators.push(`Valid TLD: .${tld}`);
          } else {
            warnings.push('Invalid top-level domain');
          }
        } else {
          warnings.push('Malformed domain');
        }
      } else {
        warnings.push('Missing domain');
      }
    }
    
    const maxPoints = totalTests + 2;
    confidence = Math.max(0.05, Math.min(0.95, (validationPoints / maxPoints)));
  }
  
  // Phone validation
  else if (match.type === 'PHONE') {
    let validationPoints = 0;
    let totalTests = 0;
    const digits = match.original.replace(/\D/g, '');
    
    totalTests++;
    if (digits.length >= 10 && digits.length <= 15) {
      validationPoints++;
    } else {
      warnings.push('Invalid phone number length');
    }
    
    totalTests++;
    const hasRealisticPattern = (
      !(/(\d)\1{5,}/.test(digits)) &&
      !(/0123456789|9876543210/.test(digits))
    );
    
    if (hasRealisticPattern) {
      validationPoints++;
      validators.push('Realistic number pattern');
    } else {
      warnings.push('Suspicious number pattern');
    }
    
    const maxPoints = totalTests + 2;
    confidence = Math.max(0.05, Math.min(0.95, (validationPoints / maxPoints)));
  }
  
  // Default for unknown types
  else {
    confidence = 0.35;
    warnings.push('Limited validation available for this PII type');
  }

  if (match.original && match.original.length < 4) {
    confidence *= 0.7;
    warnings.push('Very short match');
  }

  confidence = Math.round(confidence * 1000) / 1000;

  const tooltip = [
    validators.length > 0 ? `✅ Passed: ${validators.join(', ')}` : '',
    warnings.length > 0 ? `⚠️ Issues: ${warnings.join(', ')}` : '',
    `Final confidence: ${(confidence * 100).toFixed(1)}%`
  ].filter(Boolean).join(' | ');

  return { confidence, badges, tooltip };
};

// Luhn algorithm for credit card validation
const luhnCheck = (cardNumber) => {
  let sum = 0;
  let alternate = false;
  
  for (let i = cardNumber.length - 1; i >= 0; i--) {
    let n = parseInt(cardNumber.charAt(i), 10);
    
    if (alternate) {
      n *= 2;
      if (n > 9) {
        n = (n % 10) + 1;
      }
    }
    
    sum += n;
    alternate = !alternate;
  }
  
  return sum % 10 === 0;
};

const isCloseToLuhnValid = (cardNumber) => {
  for (let i = 0; i < cardNumber.length; i++) {
    const originalDigit = parseInt(cardNumber[i]);
    
    for (const delta of [-1, 1]) {
      const newDigit = originalDigit + delta;
      if (newDigit >= 0 && newDigit <= 9) {
        const modifiedNumber = cardNumber.substring(0, i) + newDigit + cardNumber.substring(i + 1);
        if (luhnCheck(modifiedNumber)) {
          return true;
        }
      }
    }
  }
  return false;
};

const ResultsPage = () => {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(null);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Extract names helper function - used in both components and PDF generation
  const extractNames = (match) => {
    // Use rowContext from backend if available
    if (match.rowContext) {
      return {
        firstName: match.rowContext.firstName || '',
        lastName: match.rowContext.lastName || ''
      };
    }
    // Fallback: try to extract from value if it's a PERSON_NAME type
    if (match.type === 'PERSON_NAME' && match.value) {
      const nameParts = match.value.split(' ').filter(part => part.length > 0);
      return {
        firstName: nameParts[0] || '',
        lastName: nameParts.slice(1).join(' ') || ''
      };
    }
    return { firstName: '', lastName: '' };
  };

  const enhancedMatches = React.useMemo(() => {
    if (!result?.piiMatches) return [];
    
    return result.piiMatches.map((match, index) => {
      try {
        const { confidence, badges, tooltip } = calculateConfidence(match);
        const { firstName, lastName } = extractNames(match);        return {
          ...match,
          id: match.id || `${match.type || 'unknown'}-${index}`,
          confidence: confidence || 0.5,
          badges: badges || [],
          tooltip: tooltip || 'No validation information available',
          firstName,
          lastName,
          deidMethod: match.deidMethod || 'anonymize'
        };
      } catch (error) {
        console.error('Error processing match:', match, error);
        return {
          ...match,
          id: match.id || `error-${index}`,
          confidence: 0.3,
          badges: [],
          tooltip: 'Error processing match',
          firstName: '',
          lastName: '',
          deidMethod: match.deidMethod || 'anonymize'
        };
      }
    });
  }, [result?.piiMatches]);

  // Pagination logic
  const totalItems = enhancedMatches.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentMatches = enhancedMatches.slice(startIndex, endIndex);

  // Reset to first page when matches change
  useEffect(() => {
    setCurrentPage(1);
  }, [enhancedMatches]);

  // Pagination handlers
  const goToPage = (page) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const goToNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const goToPrevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  const generateCSVData = (result, enhancedMatches) => {
    let csvContent = '';
    
    // Header section with analysis summary
    csvContent += 'PII DETECTION & ANALYSIS REPORT\n';
    csvContent += `Job ID,${result.jobId || 'Unknown'}\n`;
    csvContent += `File,${result.filename || 'Unknown'}\n`;
    csvContent += `Generated,${new Date().toLocaleString()}\n`;
    csvContent += '\n';
    
    // Summary Statistics
    csvContent += 'SUMMARY STATISTICS\n';
    const totalMatches = result.matches?.length || 0;
    const truePositives = result.matches?.filter(m => m.validationStatus === 'VALID').length || 0;
    const falsePositives = result.matches?.filter(m => m.validationStatus === 'INVALID').length || 0;
    const pendingReview = result.matches?.filter(m => m.validationStatus === 'PENDING').length || 0;
    
    csvContent += `Total Matches,${totalMatches}\n`;
    csvContent += `True Positives,${truePositives}\n`;
    csvContent += `False Positives,${falsePositives}\n`;
    csvContent += `Pending Review,${pendingReview}\n`;
    csvContent += `Accuracy Rate,${totalMatches > 0 ? Math.round((truePositives/totalMatches)*100) : 0}%\n`;
    csvContent += '\n';
    
    // Confidence Distribution Analysis
    csvContent += 'CONFIDENCE DISTRIBUTION\n';
    const confidenceRanges = {
      'High (90-100%)': 0,
      'Medium (70-89%)': 0,
      'Low (50-69%)': 0,
      'Very Low (<50%)': 0
    };
    
    result.matches?.forEach(match => {
      const conf = match.confidence * 100;
      if (conf >= 90) confidenceRanges['High (90-100%)']++;
      else if (conf >= 70) confidenceRanges['Medium (70-89%)']++;
      else if (conf >= 50) confidenceRanges['Low (50-69%)']++;
      else confidenceRanges['Very Low (<50%)']++;
    });
    
    Object.entries(confidenceRanges).forEach(([range, count]) => {
      const percentage = totalMatches > 0 ? Math.round((count / totalMatches) * 100) : 0;
      csvContent += `${range},${count},${percentage}%\n`;
    });
    csvContent += '\n';
    
    // PII Type Breakdown
    csvContent += 'PII TYPE BREAKDOWN\n';
    const typeCount = {};
    result.matches?.forEach(match => {
      typeCount[match.type] = (typeCount[match.type] || 0) + 1;
    });
    
    csvContent += 'Type,Count,Percentage\n';
    Object.entries(typeCount).forEach(([type, count]) => {
      const percentage = totalMatches > 0 ? Math.round((count / totalMatches) * 100) : 0;
      csvContent += `${type},${count},${percentage}%\n`;
    });
    csvContent += '\n';
    
    // Detailed Matches Table
    csvContent += 'DETECTED PII MATCHES\n';
    csvContent += 'First Name,Last Name,De-identified Value,Method,Validation,Confidence\n';
    
    enhancedMatches.forEach((match) => {
      const row = [
        match.firstName || '',
        match.lastName || '',
        `"${(match.deidentified || match.value || '').replace(/"/g, '""')}"`,
        (match.deidMethod || 'anonymize').toUpperCase(),
        match.validationStatus || 'Unknown',
        ((match.confidence || 0) * 100).toFixed(0) + '%'
      ];
      csvContent += row.join(',') + '\n';
    });

    return csvContent;
  };

  // Generate PDF with specific page elements (table from Results, charts from Analysis)
  const generateFastPDF = async (result, enhancedMatches) => {
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const lineHeight = 6;
      
      // Title page
      pdf.setFontSize(24);
      pdf.setFont('helvetica', 'bold');
      pdf.text('PII Detection & Analysis Report', pageWidth / 2, 40, { align: 'center' });
      
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Job ID: ${result.jobId || 'Unknown'}`, pageWidth / 2, 60, { align: 'center' });
      pdf.text(`File: ${result.filename || 'Unknown'}`, pageWidth / 2, 75, { align: 'center' });
      pdf.text(`Generated: ${new Date().toLocaleString()}`, pageWidth / 2, 90, { align: 'center' });

      // Summary Statistics
      pdf.addPage();
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Detection Summary', margin, 20);
      
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      let yPos = 35;
      
      const stats = {
        'Total Matches': result.matches?.length || 0,
        'True Positives': result.matches?.filter(m => m.validationStatus === 'VALID').length || 0,
        'False Positives': result.matches?.filter(m => m.validationStatus === 'INVALID').length || 0,
        'Pending Review': result.matches?.filter(m => m.validationStatus === 'PENDING').length || 0
      };
      
      Object.entries(stats).forEach(([key, value]) => {
        pdf.text(`${key}: ${value}`, margin, yPos);
        yPos += lineHeight + 2;
      });

      // Detected PII Matches Table (Fast text-based)
      pdf.addPage();
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Detected PII Matches', margin, 20);
      
      // Table headers
      pdf.setFontSize(9);
      yPos = 35;
      const colWidths = [20, 35, 15, 20, 25, 35];
      const headers = ['Type', 'Value', 'Row', 'Confidence', 'Status', 'Anonymized'];
      
      // Draw headers
      pdf.setFont('helvetica', 'bold');
      let xPos = margin;
      headers.forEach((header, i) => {
        pdf.text(header, xPos, yPos);
        xPos += colWidths[i];
      });
      yPos += lineHeight;
      
      // Draw line under headers
      pdf.line(margin, yPos, pageWidth - margin, yPos);
      yPos += 3;
      
      // Table data (limit for speed)
      pdf.setFont('helvetica', 'normal');
      const displayMatches = result.matches?.slice(0, 50) || []; // Limit to 50 for speed
      
      displayMatches.forEach((match, index) => {
        if (yPos > pageHeight - 15) {
          pdf.addPage();
          yPos = 15;
        }
        
        xPos = margin;
        const rowData = [
          match.type || '',
          (match.value || '').substring(0, 12) + (match.value?.length > 12 ? '...' : ''),
          match.row?.toString() || '',
          match.confidence ? `${Math.round(match.confidence * 100)}%` : '',
          match.validationStatus || '',
          (match.anonymizedValue || '').substring(0, 12) + (match.anonymizedValue?.length > 12 ? '...' : '')
        ];
        
        rowData.forEach((data, i) => {
          pdf.text(data, xPos, yPos);
          xPos += colWidths[i];
        });
        yPos += lineHeight;
      });

      // Analysis Summary (Text-based charts for speed)
      pdf.addPage();
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Analysis Dashboard Summary', margin, 20);
      
      yPos = 40;
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      
      // Confidence Distribution (Text representation)
      const confidenceRanges = {
        'High (90-100%)': 0,
        'Medium (70-89%)': 0,
        'Low (50-69%)': 0,
        'Very Low (<50%)': 0
      };
      
      result.matches?.forEach(match => {
        const conf = match.confidence * 100;
        if (conf >= 90) confidenceRanges['High (90-100%)']++;
        else if (conf >= 70) confidenceRanges['Medium (70-89%)']++;
        else if (conf >= 50) confidenceRanges['Low (50-69%)']++;
        else confidenceRanges['Very Low (<50%)']++;
      });
      
      pdf.setFont('helvetica', 'bold');
      pdf.text('Confidence Distribution:', margin, yPos);
      yPos += lineHeight + 2;
      pdf.setFont('helvetica', 'normal');
      
      Object.entries(confidenceRanges).forEach(([range, count]) => {
        const percentage = result.matches?.length ? Math.round((count / result.matches.length) * 100) : 0;
        pdf.text(`  ${range}: ${count} matches (${percentage}%)`, margin + 5, yPos);
        yPos += lineHeight;
      });
      
      yPos += 10;
      
      // TP/FP Distribution (Text representation)
      pdf.setFont('helvetica', 'bold');
      pdf.text('True Positive / False Positive Distribution:', margin, yPos);
      yPos += lineHeight + 2;
      pdf.setFont('helvetica', 'normal');
      
      const tpCount = stats['True Positives'];
      const fpCount = stats['False Positives'];
      const total = tpCount + fpCount;
      
      if (total > 0) {
        pdf.text(`  True Positives: ${tpCount} (${Math.round((tpCount/total)*100)}%)`, margin + 5, yPos);
        yPos += lineHeight;
        pdf.text(`  False Positives: ${fpCount} (${Math.round((fpCount/total)*100)}%)`, margin + 5, yPos);
        yPos += lineHeight;
        pdf.text(`  Accuracy Rate: ${Math.round((tpCount/total)*100)}%`, margin + 5, yPos);
      } else {
        pdf.text('  No validation data available', margin + 5, yPos);
      }

      // PII Type Breakdown
      yPos += 15;
      pdf.setFont('helvetica', 'bold');
      pdf.text('PII Type Breakdown:', margin, yPos);
      yPos += lineHeight + 2;
      pdf.setFont('helvetica', 'normal');
      
      const typeCount = {};
      result.matches?.forEach(match => {
        typeCount[match.type] = (typeCount[match.type] || 0) + 1;
      });
      
      Object.entries(typeCount).forEach(([type, count]) => {
        const percentage = result.matches?.length ? Math.round((count / result.matches.length) * 100) : 0;
        pdf.text(`  ${type}: ${count} matches (${percentage}%)`, margin + 5, yPos);
        yPos += lineHeight;
      });

      return pdf;
    } catch (error) {
      console.error('Error generating PDF:', error);
      throw error;
    }
  };

  // Generate PDF by capturing actual page layouts as they appear
  const generatePageCapturePDF = async (result, enhancedMatches) => {
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 15;
      let yPosition = margin;
      
      // Helper function to add text with line breaks
      const addText = (text, x, y, options = {}) => {
        pdf.text(text, x, y, options);
        return y + (options.lineHeight || 7);
      };
      
      // Helper function to check if we need a new page
      const checkNewPage = (requiredSpace = 20) => {
        if (yPosition + requiredSpace > pageHeight - margin) {
          pdf.addPage();
          yPosition = margin;
        }
      };
      
      // Title page
      pdf.setFontSize(24);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('PII Detection & Analysis Report', pageWidth / 2, 40, { align: 'center' });
      
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'normal');
      yPosition = addText(`Job ID: ${result.jobId || 'Unknown'}`, pageWidth / 2, yPosition + 10, { align: 'center' });
      yPosition = addText(`File: ${result.filename || 'Unknown'}`, pageWidth / 2, yPosition + 5, { align: 'center' });
      yPosition = addText(`Generated: ${new Date().toLocaleString()}`, pageWidth / 2, yPosition + 5, { align: 'center' });
      
      // Summary statistics
      const totalTp = enhancedMatches.filter(m => m.validationStatus === 'TP').length;
      const totalFp = enhancedMatches.filter(m => m.validationStatus === 'FP').length;
      const totalMatches = enhancedMatches.length;
      const accuracy = totalMatches > 0 ? ((totalTp / totalMatches) * 100).toFixed(1) : '0.0';
      const precision = (totalTp + totalFp) > 0 ? ((totalTp / (totalTp + totalFp)) * 100).toFixed(1) : '0.0';
      
      yPosition += 20;
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('Summary Statistics', margin, yPosition);
      
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      yPosition = addText(`Total Matches: ${totalMatches}`, margin, yPosition + 10);
      yPosition = addText(`True Positives: ${totalTp}`, margin, yPosition + 5);
      yPosition = addText(`False Positives: ${totalFp}`, margin, yPosition + 5);
      yPosition = addText(`Accuracy: ${accuracy}%`, margin, yPosition + 5);
      yPosition = addText(`Precision: ${precision}%`, margin, yPosition + 5);

      // Results Section
      pdf.addPage();
      yPosition = margin;
      
      pdf.setFontSize(20);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('Detection Results', margin, yPosition);
      
      // Group matches by type
      const matchesByType = enhancedMatches.reduce((acc, match) => {
        const type = match.piiType || 'Unknown';
        if (!acc[type]) acc[type] = [];
        acc[type].push(match);
        return acc;
      }, {});
      
      Object.entries(matchesByType).forEach(([type, matches]) => {
        checkNewPage(30);
        
        pdf.setFontSize(16);
        pdf.setFont('helvetica', 'bold');
        yPosition = addText(`${type.toUpperCase()} (${matches.length} matches)`, margin, yPosition + 10);
        
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'normal');
        
        matches.slice(0, 10).forEach((match, index) => { // Limit to 10 per type for readability
          checkNewPage(15);
          
          const status = match.validationStatus === 'TP' ? '✓ Valid' : '✗ Invalid';
          const confidence = `${(match.confidence * 100).toFixed(0)}%`;
          const value = match.value || 'N/A';
          const context = match.context ? match.context.substring(0, 50) + '...' : 'No context';
          
          yPosition = addText(`${index + 1}. ${status} (${confidence}) - ${value}`, margin + 5, yPosition + 5);
          yPosition = addText(`   Context: ${context}`, margin + 5, yPosition + 3);
        });
        
        if (matches.length > 10) {
          yPosition = addText(`   ... and ${matches.length - 10} more matches`, margin + 5, yPosition + 5);
        }
      });

      // Analysis Section (Statistics)
      pdf.addPage();
      yPosition = margin;
      
      pdf.setFontSize(20);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('Statistical Analysis', margin, yPosition);
      
      // By PII Type Analysis
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('Analysis by PII Type', margin, yPosition + 15);
      
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      
      Object.entries(matchesByType).forEach(([type, matches]) => {
        checkNewPage(25);
        
        const typeTp = matches.filter(m => m.validationStatus === 'TP').length;
        const typeFp = matches.filter(m => m.validationStatus === 'FP').length;
        const typeTotal = matches.length;
        const typeAccuracy = typeTotal > 0 ? ((typeTp / typeTotal) * 100).toFixed(1) : '0.0';
        const typePrecision = (typeTp + typeFp) > 0 ? ((typeTp / (typeTp + typeFp)) * 100).toFixed(1) : '0.0';
        
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
        yPosition = addText(`${type}`, margin, yPosition + 10);
        
        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'normal');
        yPosition = addText(`  Total Matches: ${typeTotal}`, margin + 5, yPosition + 6);
        yPosition = addText(`  True Positives: ${typeTp}`, margin + 5, yPosition + 5);
        yPosition = addText(`  False Positives: ${typeFp}`, margin + 5, yPosition + 5);
        yPosition = addText(`  Accuracy: ${typeAccuracy}%`, margin + 5, yPosition + 5);
        yPosition = addText(`  Precision: ${typePrecision}%`, margin + 5, yPosition + 5);
      });
      
      // Confidence Distribution
      checkNewPage(50);
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      yPosition = addText('Confidence Distribution', margin, yPosition + 15);
      
      const confidenceRanges = {
        'High (80-100%)': enhancedMatches.filter(m => m.confidence >= 0.8).length,
        'Medium (60-79%)': enhancedMatches.filter(m => m.confidence >= 0.6 && m.confidence < 0.8).length,
        'Low (40-59%)': enhancedMatches.filter(m => m.confidence >= 0.4 && m.confidence < 0.6).length,
        'Very Low (<40%)': enhancedMatches.filter(m => m.confidence < 0.4).length
      };
      
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      Object.entries(confidenceRanges).forEach(([range, count]) => {
        const percentage = totalMatches > 0 ? ((count / totalMatches) * 100).toFixed(1) : '0.0';
        yPosition = addText(`${range}: ${count} matches (${percentage}%)`, margin + 5, yPosition + 8);
      });

      return pdf;
    } catch (error) {
      console.error('Error generating PDF:', error);
      throw error;
    }
  };

  // Generate comprehensive PDF with full analytics and results content
  const generateActualPDF = async (result, enhancedMatches) => {
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 15;
    const contentWidth = pageWidth - 2 * margin;
    
    let yPos = margin;
    const lineHeight = 6;
    const sectionGap = 10;
    
    const now = new Date();
    const totalMatches = enhancedMatches.length;
    
    // Helper function to add page if needed
    const checkPageBreak = (requiredHeight) => {
      if (yPos + requiredHeight > pageHeight - margin) {
        pdf.addPage();
        yPos = margin;
        return true;
      }
      return false;
    };
    
    // Helper function to add text with word wrapping
    const addWrappedText = (text, fontSize = 10, isBold = false, color = [0, 0, 0]) => {
      pdf.setFontSize(fontSize);
      pdf.setTextColor(color[0], color[1], color[2]);
      if (isBold) pdf.setFont('helvetica', 'bold');
      else pdf.setFont('helvetica', 'normal');
      
      const lines = pdf.splitTextToSize(text, contentWidth);
      const textHeight = lines.length * lineHeight;
      
      checkPageBreak(textHeight);
      
      pdf.text(lines, margin, yPos);
      yPos += textHeight;
      
      return textHeight;
    };
    
    // Helper function to add section header
    const addSectionHeader = (title, subtitle = null) => {
      checkPageBreak(20);
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(31, 41, 55); // Gray-900
      pdf.text(title, margin, yPos);
      yPos += 10;
      
      if (subtitle) {
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(107, 114, 128); // Gray-500
        pdf.text(subtitle, margin, yPos);
        yPos += 8;
      }
      yPos += 5;
    };
    
    // Helper function to draw progress bar
    const drawProgressBar = (x, y, width, height, percentage, color) => {
      // Background
      pdf.setFillColor(229, 231, 235); // Gray-200
      pdf.rect(x, y, width, height, 'F');
      
      // Progress
      pdf.setFillColor(color[0], color[1], color[2]);
      pdf.rect(x, y, width * (percentage / 100), height, 'F');
    };
    
    // Title Page
    pdf.setFontSize(24);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(31, 41, 55);
    pdf.text('Comprehensive PII Analysis Report', pageWidth / 2, yPos + 20, { align: 'center' });
    yPos += 40;
    
    // Job details in a box
    pdf.setDrawColor(229, 231, 235);
    pdf.setLineWidth(0.5);
    pdf.rect(margin, yPos, contentWidth, 35);
    
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Job Details', margin + 5, yPos + 10);
    
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Job ID: ${result.jobId}`, margin + 5, yPos + 18);
    pdf.text(`File: ${result.filename || 'Unknown'}`, margin + 5, yPos + 24);
    pdf.text(`Generated: ${now.toLocaleString()}`, margin + 5, yPos + 30);
    
    yPos += 50;
    
    // Calculate all statistics using consistent validation status
    const totalTp = enhancedMatches.filter(m => m.validationStatus === 'TP').length;
    const totalFp = enhancedMatches.filter(m => m.validationStatus === 'FP').length;
    const tpRate = totalMatches > 0 ? ((totalTp / totalMatches) * 100).toFixed(1) : '0.0';
    const fpRate = totalMatches > 0 ? ((totalFp / totalMatches) * 100).toFixed(1) : '0.0';
    
    // Calculate confidence stats
    const confidences = enhancedMatches.map(m => m.confidence || 0);
    const avgConfidence = confidences.length > 0 ? 
      (confidences.reduce((sum, conf) => sum + conf, 0) / confidences.length).toFixed(3) : '0.000';
    const sortedConfidences = [...confidences].sort((a, b) => a - b);
    const medianConfidence = sortedConfidences.length > 0 ? 
      (sortedConfidences.length % 2 === 0 ? 
        ((sortedConfidences[sortedConfidences.length/2 - 1] + sortedConfidences[sortedConfidences.length/2]) / 2).toFixed(3) :
        sortedConfidences[Math.floor(sortedConfidences.length/2)].toFixed(3)) : '0.000';
    
    // Use the same accuracy calculation as Analysis page for consistency
    const calculateAccuracyScore = (matches, threshold = 0.7) => {
      if (!matches || matches.length === 0) return 0;
      const correctPredictions = matches.filter((match) => {
        const isHighConfidence = (match.confidence || 0) >= threshold;
        const isValidated = match.validationStatus === 'TP';
        return (isHighConfidence && isValidated) || (!isHighConfidence && !isValidated);
      });
      return (correctPredictions.length / matches.length) * 100;
    };
    
    const accuracy = calculateAccuracyScore(enhancedMatches).toFixed(1);
    
    // Executive Summary Section
    addSectionHeader('Executive Summary', 'Key Performance Indicators and Overall Statistics');
    
    // KPI Cards - 2x4 grid
    const cardWidth = (contentWidth - 10) / 2;
    const cardHeight = 20;
    const cardGap = 5;
    
    const kpiData = [
      { label: '✓ Overall TP', value: totalTp, color: [16, 185, 129], bgColor: [236, 253, 245] },
      { label: '✗ Overall FP', value: totalFp, color: [239, 68, 68], bgColor: [254, 242, 242] },
      { label: '📈 TP Rate', value: `${tpRate}%`, color: [59, 130, 246], bgColor: [239, 246, 255] },
      { label: '📉 FP Rate', value: `${fpRate}%`, color: [147, 51, 234], bgColor: [245, 243, 255] },
      { label: '🎯 Accuracy', value: `${accuracy}%`, color: [34, 197, 94], bgColor: [240, 253, 244] },
      { label: '📊 Avg Confidence', value: avgConfidence, color: [249, 115, 22], bgColor: [255, 247, 237] },
      { label: '📏 Median', value: medianConfidence, color: [168, 85, 247], bgColor: [250, 245, 255] },
      { label: '📋 Total Matches', value: totalMatches, color: [75, 85, 99], bgColor: [249, 250, 251] }
    ];
    
    for (let i = 0; i < kpiData.length; i++) {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const x = margin + col * (cardWidth + cardGap);
      const y = yPos + row * (cardHeight + cardGap);
      
      checkPageBreak(cardHeight + cardGap);
      
      const kpi = kpiData[i];
      
      // Card background
      pdf.setFillColor(kpi.bgColor[0], kpi.bgColor[1], kpi.bgColor[2]);
      pdf.rect(x, y, cardWidth, cardHeight, 'F');
      
      // Border
      pdf.setDrawColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      pdf.setLineWidth(0.5);
      pdf.rect(x, y, cardWidth, cardHeight);
      
      // Value
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      pdf.text(String(kpi.value), x + 5, y + 8);
      
      // Label
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(75, 85, 99); // Gray-600
      pdf.text(kpi.label, x + 5, y + 15);
    }
    
    yPos += Math.ceil(kpiData.length / 2) * (cardHeight + cardGap) + sectionGap;
    
    // Compute TP/FP by type for analytics
    const typeStats = {};
    enhancedMatches.forEach((match) => {
      const type = match.type || 'UNKNOWN';
      if (!typeStats[type]) {
        typeStats[type] = { tp: 0, fp: 0, total: 0 };
      }
      typeStats[type].total++;
      if (match.validationStatus === 'TP') {
        typeStats[type].tp++;
      } else if (match.validationStatus === 'FP') {
        typeStats[type].fp++;
      }
    });
    
    // Analytics Section - TP/FP Distribution by Type
    addSectionHeader('Analytics Dashboard', 'Detailed breakdown of PII detection performance by type');
    
    Object.entries(typeStats).forEach(([type, stats]) => {
      checkPageBreak(25);
      
      const total = stats.tp + stats.fp;
      const tpPercent = total > 0 ? ((stats.tp / total) * 100).toFixed(1) : '0.0';
      const fpPercent = total > 0 ? ((stats.fp / total) * 100).toFixed(1) : '0.0';
      
      // Type header
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(31, 41, 55);
      pdf.text(type.replace('_', ' '), margin, yPos);
      yPos += 8;
      
      // Stats
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(107, 114, 128);
      pdf.text(`Total: ${stats.total} | TP: ${stats.tp} (${tpPercent}%) | FP: ${stats.fp} (${fpPercent}%)`, margin + 5, yPos);
      yPos += 6;
      
      // Progress bars
      const barWidth = contentWidth - 20;
      const barHeight = 4;
      
      // TP Bar
      pdf.setFontSize(8);
      pdf.text('True Positives:', margin + 5, yPos);
      drawProgressBar(margin + 35, yPos - 3, barWidth - 35, barHeight, parseFloat(tpPercent), [16, 185, 129]);
      yPos += 8;
      
      // FP Bar
      pdf.text('False Positives:', margin + 5, yPos);
      drawProgressBar(margin + 35, yPos - 3, barWidth - 35, barHeight, parseFloat(fpPercent), [99, 102, 241]);
      yPos += 12;
    });
    
    // Confidence Distribution Section
    addSectionHeader('Confidence Analysis', 'Distribution of confidence scores across all matches');
    
    const confidenceRanges = [
      { range: '0.0 - 0.2', min: 0.0, max: 0.2 },
      { range: '0.2 - 0.4', min: 0.2, max: 0.4 },
      { range: '0.4 - 0.6', min: 0.4, max: 0.6 },
      { range: '0.6 - 0.8', min: 0.6, max: 0.8 },
      { range: '0.8 - 1.0', min: 0.8, max: 1.0 }
    ];
    
    confidenceRanges.forEach(({ range, min, max }) => {
      const count = confidences.filter(c => c >= min && c < max).length;
      const percentage = confidences.length > 0 ? ((count / confidences.length) * 100).toFixed(1) : '0.0';
      
      checkPageBreak(12);
      
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`${range}: ${count} matches (${percentage}%)`, margin + 5, yPos);
      
      // Mini bar chart
      const barWidth = 100;
      drawProgressBar(margin + contentWidth - barWidth - 5, yPos - 3, barWidth, 4, parseFloat(percentage), [139, 92, 246]);
      yPos += 8;
    });
    
    yPos += sectionGap;
    
    // Detailed Results Section
    addSectionHeader('Detailed Match Results', 'Complete list of all detected PII with validation status');
    
    // Table headers
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(31, 41, 55);
    
    const colWidths = [15, 25, 35, 25, 20, 25, 25];
    const colHeaders = ['#', 'First Name', 'Last Name', 'PII Type', 'Status', 'Confidence', 'Method'];
    let xPos = margin;
    
    colHeaders.forEach((header, i) => {
      pdf.text(header, xPos, yPos);
      xPos += colWidths[i];
    });
    yPos += 8;
    
    // Table content
    enhancedMatches.slice(0, 50).forEach((match, index) => {
      checkPageBreak(8);
      
      const names = extractNames(match);
      const status = match.validationStatus === 'TP' ? 'TP' : 
                    match.validationStatus === 'FP' ? 'FP' : 'Unknown';
      const confidence = (match.confidence || 0).toFixed(3);
      const method = match.deidMethod || 'anonymize';
      
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(75, 85, 99);
      
      xPos = margin;
      const rowData = [
        (index + 1).toString(),
        names.firstName || '-',
        names.lastName || '-',
        (match.type || 'UNKNOWN').replace('_', ' '),
        status,
        confidence,
        method.toUpperCase()
      ];
      
      rowData.forEach((data, i) => {
        const text = pdf.splitTextToSize(data, colWidths[i] - 2);
        pdf.text(text, xPos + 1, yPos);
        xPos += colWidths[i];
      });
      
      yPos += 6;
    });
    
    if (enhancedMatches.length > 50) {
      checkPageBreak(8);
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(107, 114, 128);
      pdf.text(`... and ${enhancedMatches.length - 50} more matches`, margin, yPos);
      yPos += 10;
    }
    
    // Summary Footer
    checkPageBreak(30);
    yPos += 10;
    pdf.setDrawColor(229, 231, 235);
    pdf.line(margin, yPos, margin + contentWidth, yPos);
    yPos += 10;
    
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(107, 114, 128);
    pdf.text('Report generated by PII Cleaner - Advanced Privacy Protection System', margin, yPos);
    pdf.text(`Total processing time: ${now.toLocaleTimeString()}`, margin, yPos + 6);
    pdf.text(`Analysis confidence threshold: 70% | Total pages: ${pdf.internal.getNumberOfPages()}`, margin, yPos + 12);
    
    return pdf;
  };

  // Generate comprehensive PDF content including everything from AnalysisPage.jsx (kept for compatibility)
  const generatePDFContent = (result, enhancedMatches) => {
    const now = new Date();
    const totalMatches = enhancedMatches.length;
    
    // Compute TP/FP by type (same logic as AnalysisPage.jsx)
    const computeTpFpByType = (matches) => {
      const typeStats = {};
      matches.forEach((match) => {
        const type = match.type || 'UNKNOWN';
        if (!typeStats[type]) {
          typeStats[type] = { TP: 0, FP: 0, total: 0 };
        }
        if (match.validationStatus === 'TP') {
          typeStats[type].TP++;
        } else if (match.validationStatus === 'FP') {
          typeStats[type].FP++;
        }
        typeStats[type].total++;
      });
      return typeStats;
    };

    // Compute TP/FP rates (same logic as AnalysisPage.jsx)
    const tpFpRates = (matches) => {
      const total = matches.length;
      if (total === 0) return { tpRate: 0, fpRate: 0, totalTP: 0, totalFP: 0 };
      
      const totalTP = matches.filter(m => m.validationStatus === 'TP').length;
      const totalFP = matches.filter(m => m.validationStatus === 'FP').length;
      
      return {
        tpRate: (totalTP / total) * 100,
        fpRate: (totalFP / total) * 100,
        totalTP,
        totalFP
      };
    };

    // Compute confidence statistics (same logic as AnalysisPage.jsx)
    const computeConfidenceStats = (matches) => {
      const confidences = matches.map(m => m.confidence || 0).sort((a, b) => a - b);
      if (confidences.length === 0) return { avg: 0, median: 0 };
      
      const avg = confidences.reduce((sum, conf) => sum + conf, 0) / confidences.length;
      const median = confidences[Math.floor(confidences.length / 2)];
      
      return { avg, median };
    };

    // Calculate accuracy score (same logic as AnalysisPage.jsx)
    const calculateAccuracyScore = (matches, threshold = 0.7) => {
      if (!matches || matches.length === 0) return 0;
      const correctPredictions = matches.filter((match) => {
        const isHighConfidence = (match.confidence || 0) >= threshold;
        const isValidated = match.validationStatus === 'TP';
        return (isHighConfidence && isValidated) || (!isHighConfidence && !isValidated);
      });
      return (correctPredictions.length / matches.length) * 100;
    };

    // Calculate all metrics
    const typeStats = computeTpFpByType(enhancedMatches);
    const rates = tpFpRates(enhancedMatches);
    const confStats = computeConfidenceStats(enhancedMatches);
    const accuracy = calculateAccuracyScore(enhancedMatches);
    const piiTypes = new Set(enhancedMatches.map(m => m.type)).size;

    // Confidence distribution for TP matches only (same as AnalysisPage.jsx)
    const confidenceRanges = { '0-0.2': 0, '0.2-0.4': 0, '0.4-0.6': 0, '0.6-0.8': 0, '0.8-1.0': 0 };
    enhancedMatches.forEach(match => {
      if (match.validationStatus === 'TP') {
        const conf = match.confidence || 0;
        if (conf < 0.2) confidenceRanges['0-0.2']++;
        else if (conf < 0.4) confidenceRanges['0.2-0.4']++;
        else if (conf < 0.6) confidenceRanges['0.4-0.6']++;
        else if (conf < 0.8) confidenceRanges['0.6-0.8']++;
        else confidenceRanges['0.8-1.0']++;
      }
    });

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>PII Analysis Report - ${result.jobId}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; background: #f8fafc; padding: 20px; }
        .container { max-width: 1200px; margin: 0 auto; background: white; border-radius: 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); overflow: hidden; }
        .header { background: linear-gradient(135deg, #3b82f6 0%, #6366f1 100%); color: white; padding: 40px; text-align: center; }
        .header h1 { font-size: 2.5em; margin-bottom: 10px; font-weight: bold; }
        .header p { font-size: 1.1em; opacity: 0.9; }
        
        .analysis-section { padding: 40px; background: white; border-bottom: 3px solid #e5e7eb; }
        .analysis-section h2 { color: #1f2937; margin-bottom: 30px; font-size: 1.8em; text-align: center; }
        .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px; margin-bottom: 40px; }
        .kpi-card { background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%); padding: 25px; border-radius: 12px; text-align: center; border: 2px solid #e5e7eb; transition: all 0.3s ease; }
        .kpi-card:hover { transform: translateY(-2px); box-shadow: 0 8px 25px rgba(0,0,0,0.1); }
        .kpi-number { font-size: 2.2em; font-weight: bold; margin-bottom: 8px; }
        .kpi-label { font-size: 0.85em; color: #6b7280; font-weight: 600; text-transform: uppercase; }
        .green { color: #10b981; border-color: #a7f3d0; background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); }
        .red { color: #ef4444; border-color: #fecaca; background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%); }
        .blue { color: #3b82f6; border-color: #bfdbfe; background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); }
        .purple { color: #8b5cf6; border-color: #c4b5fd; background: linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%); }
        .orange { color: #f97316; border-color: #fed7aa; background: linear-gradient(135deg, #fff7ed 0%, #fed7aa 100%); }
        .indigo { color: #6366f1; border-color: #c7d2fe; background: linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%); }
        .yellow { color: #f59e0b; border-color: #fde68a; background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%); }
        
        .charts-section { padding: 40px; background: #fafafa; }
        .charts-section h2 { color: #1f2937; margin-bottom: 30px; font-size: 1.8em; text-align: center; }
        
        /* Charts layout - side by side */
        .charts-side-by-side { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
        .chart-full-width { grid-column: 1 / -1; }
        
        /* Enhanced Chart Styling for Visual Charts */
        .chart-container { background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); border: 1px solid #e5e7eb; }
        .chart-title { font-size: 1.4em; font-weight: bold; color: #1f2937; margin-bottom: 20px; text-align: center; }
        
        /* Stacked Bar Chart for TP/FP Distribution */
        .stacked-chart { display: grid; gap: 20px; max-width: 600px; margin: 0 auto; }
        .bar-item { display: flex; flex-direction: column; align-items: center; }
        .bar-label { font-weight: 600; font-size: 0.9em; margin-bottom: 10px; color: #374151; }
        .bar-container { width: 120px; height: 200px; background: #f3f4f6; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column-reverse; position: relative; border: 2px solid #e5e7eb; }
        .bar-segment-tp { background: linear-gradient(180deg, #10b981 0%, #059669 100%); border-top: 1px solid #047857; }
        .bar-segment-fp { background: linear-gradient(180deg, #6366f1 0%, #4f46e5 100%); border-top: 1px solid #4338ca; }
        .bar-value { position: absolute; width: 100%; text-align: center; font-size: 0.7em; font-weight: bold; color: white; text-shadow: 1px 1px 2px rgba(0,0,0,0.5); }
        .bar-legend { display: flex; justify-content: center; gap: 20px; margin-top: 20px; }
        .legend-item { display: flex; align-items: center; font-size: 0.9em; }
        .legend-color { width: 16px; height: 16px; border-radius: 4px; margin-right: 8px; }
        .legend-tp { background: linear-gradient(135deg, #10b981 0%, #059669 100%); }
        .legend-fp { background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); }
        
        /* Pie Chart Visualization */
        .pie-chart-visual { display: flex; justify-content: center; align-items: center; margin: 40px 0; }
        .pie-wrapper { position: relative; width: 200px; height: 200px; margin: 0 40px; }
        .pie-chart-svg { width: 200px; height: 200px; border-radius: 50%; transform: rotate(-90deg); }
        .pie-segment { fill: none; stroke-width: 40; }
        .pie-tp-segment { stroke: #10b981; }
        .pie-fp-segment { stroke: #6366f1; }
        .pie-center-text { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); text-align: center; }
        .pie-total { font-size: 1.8em; font-weight: bold; color: #1f2937; }
        .pie-subtitle { font-size: 0.8em; color: #6b7280; }
        
        /* Histogram for Confidence Distribution */
        .histogram-chart { max-width: 500px; margin: 0 auto; }
        .histogram-bars { display: flex; align-items: end; justify-content: space-between; height: 150px; background: linear-gradient(to top, #f9fafb 0%, transparent 100%); padding: 10px; border-radius: 8px; border: 1px solid #e5e7eb; }
        .histogram-bar { width: 60px; background: linear-gradient(180deg, #8b5cf6 0%, #6366f1 100%); border-radius: 4px 4px 0 0; position: relative; display: flex; align-items: end; justify-content: center; margin: 0 5px; min-height: 5px; border: 1px solid #6366f1; }
        .histogram-value { position: absolute; top: -25px; font-size: 0.8em; font-weight: bold; color: #374151; text-align: center; width: 100%; }
        .histogram-labels { display: flex; justify-content: space-between; margin-top: 15px; padding: 0 15px; }
        .histogram-label { font-size: 0.8em; color: #6b7280; font-weight: 600; }
        
        .type-chart { display: grid; gap: 15px; }
        .type-row { display: flex; align-items: center; background: #f9fafb; padding: 15px; border-radius: 8px; }
        .type-label { width: 120px; font-weight: 600; font-size: 0.9em; }
        .type-bars { flex: 1; display: flex; height: 30px; border-radius: 15px; overflow: hidden; margin: 0 15px; background: #e5e7eb; }
        .type-tp { background: linear-gradient(90deg, #10b981 0%, #059669 100%); }
        .type-fp { background: linear-gradient(90deg, #6366f1 0%, #4f46e5 100%); }
        .type-stats { font-size: 0.85em; color: #6b7280; min-width: 100px; }
        
        .pie-container { display: flex; justify-content: center; align-items: center; margin: 40px 0; }
        .pie-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; max-width: 400px; }
        .pie-item { display: flex; align-items: center; background: #f9fafb; padding: 20px; border-radius: 12px; border: 2px solid #e5e7eb; }
        .pie-color { width: 30px; height: 30px; border-radius: 50%; margin-right: 15px; }
        .pie-tp { background: linear-gradient(135deg, #10b981 0%, #059669 100%); }
        .pie-fp { background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); }
        .pie-text { flex: 1; }
        .pie-value { font-size: 1.8em; font-weight: bold; color: #1f2937; }
        .pie-label { font-size: 0.9em; color: #6b7280; }
        
        .confidence-chart { display: grid; gap: 12px; }
        .confidence-row { display: flex; align-items: center; background: #f9fafb; padding: 12px; border-radius: 8px; }
        .confidence-label { width: 80px; font-weight: 600; font-size: 0.9em; }
        .confidence-bar-chart { flex: 1; height: 25px; background: #e5e7eb; border-radius: 12px; margin: 0 15px; overflow: hidden; }
        .confidence-fill-chart { height: 100%; background: linear-gradient(90deg, #8b5cf6 0%, #6366f1 100%); border-radius: 12px; }
        .confidence-value { font-size: 0.9em; font-weight: 600; color: #6b7280; min-width: 40px; }
        
        .matches-section { padding: 40px; background: white; }
        .matches-section h2 { color: #1f2937; margin-bottom: 30px; font-size: 1.8em; }
        .matches-table { width: 100%; border-collapse: collapse; margin: 20px 0; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .matches-table th { background: #374151; color: white; padding: 15px; text-align: left; font-weight: 600; text-transform: uppercase; font-size: 0.8em; }
        .matches-table td { padding: 15px; border-bottom: 1px solid #e5e7eb; }
        .matches-table tr:hover { background: #f9fafb; }
        .matches-table tr:last-child td { border-bottom: none; }
        
        .type-badge { padding: 6px 12px; border-radius: 20px; font-size: 0.75em; font-weight: 600; text-transform: uppercase; }
        .type-credit-card { background: #dbeafe; color: #1d4ed8; }
        .type-email { background: #e9d5ff; color: #7c3aed; }
        .type-phone { background: #d1fae5; color: #059669; }
        .type-aadhaar { background: #fed7aa; color: #c2410c; }
        .type-pan { background: #fecaca; color: #dc2626; }
        .type-unknown { background: #f3f4f6; color: #374151; }
        .deid-value { font-family: 'Courier New', monospace; background: #eff6ff; padding: 8px; border-radius: 6px; border: 1px solid #bfdbfe; font-size: 0.9em; }
        
        .method-badge { padding: 4px 8px; border-radius: 12px; font-size: 0.7em; font-weight: 600; border: 1px solid; }
        .method-anonymize { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
        .method-pseudonymize { background: #f3e8ff; color: #7c3aed; border-color: #d8b4fe; }
        .method-redact { background: #fef2f2; color: #dc2626; border-color: #fca5a5; }
        
        .validation-badge { padding: 4px 8px; border-radius: 12px; font-size: 0.7em; font-weight: 600; border: 1px solid; }
        .validation-tp { background: #ecfdf5; color: #059669; border-color: #a7f3d0; }
        .validation-fp { background: #fef2f2; color: #dc2626; border-color: #fca5a5; }
        .validation-unknown { background: #f9fafb; color: #6b7280; border-color: #e5e7eb; }
        
        .confidence-bar-small { width: 80px; height: 8px; background: #e5e7eb; border-radius: 4px; overflow: hidden; display: inline-block; margin-right: 8px; }
        .confidence-fill-small { height: 100%; border-radius: 4px; }
        .confidence-high { background: #10b981; }
        .confidence-medium { background: #f59e0b; }
        .confidence-low { background: #ef4444; }
        .confidence-text { font-weight: 600; font-size: 0.8em; }
        
        @media print { body { background: white; padding: 0; } .container { box-shadow: none; } }
        @page { margin: 1in; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔒 PII Detection Analysis</h1>
            <p>Job ID: ${result.jobId}</p>
        </div>

        <!-- Analysis Dashboard - Exact same as AnalysisPage.jsx -->
        <div class="analysis-section">
            <h2>📊 Analysis Dashboard</h2>
            <div class="kpi-grid">
                <div class="kpi-card green">
                    <div class="kpi-number">${rates.totalTP}</div>
                    <div class="kpi-label">✓ Overall TP</div>
                </div>
                <div class="kpi-card red">
                    <div class="kpi-number">${rates.totalFP}</div>
                    <div class="kpi-label">✗ Overall FP</div>
                </div>
                <div class="kpi-card blue">
                    <div class="kpi-number">${rates.tpRate.toFixed(1)}%</div>
                    <div class="kpi-label">📈 TP Rate</div>
                </div>
                <div class="kpi-card purple">
                    <div class="kpi-number">${rates.fpRate.toFixed(1)}%</div>
                    <div class="kpi-label">📉 FP Rate</div>
                </div>
                <div class="kpi-card orange">
                    <div class="kpi-number">${accuracy.toFixed(1)}%</div>
                    <div class="kpi-label">🎯 Accuracy</div>
                </div>
                <div class="kpi-card indigo">
                    <div class="kpi-number">${confStats.avg.toFixed(3)}</div>
                    <div class="kpi-label">📊 Avg Confidence</div>
                </div>
                <div class="kpi-card yellow">
                    <div class="kpi-number">${confStats.median.toFixed(3)}</div>
                    <div class="kpi-label">📏 Median</div>
                </div>
            </div>
        </div>

        <!-- Charts and Visualizations - Exact same as AnalysisPage.jsx -->
        <div class="charts-section">
            <h2>📊 Statistical Analysis & Visualizations</h2>
            
            <!-- Side by side charts -->
            <div class="charts-side-by-side">
                <!-- TP/FP Distribution by Type -->
                <div class="chart-container">
                    <div class="chart-title">TP/FP Distribution by PII Type</div>
                    <div class="stacked-chart">
                        ${Object.entries(typeStats).map(([type, stats]) => {
                            const total = stats.TP + stats.FP;
                            const tpHeight = total > 0 ? Math.max((stats.TP / total * 180), stats.TP > 0 ? 15 : 0) : 0;
                            const fpHeight = total > 0 ? Math.max((stats.FP / total * 180), stats.FP > 0 ? 15 : 0) : 0;
                            return `
                            <div class="bar-item">
                                <div class="bar-label">${type.replace('_', ' ')}</div>
                                <div class="bar-container">
                                    ${stats.TP > 0 ? `<div class="bar-segment-tp" style="height: ${tpHeight}px;">
                                        <div class="bar-value">${stats.TP}</div>
                                    </div>` : ''}
                                    ${stats.FP > 0 ? `<div class="bar-segment-fp" style="height: ${fpHeight}px;">
                                        <div class="bar-value">${stats.FP}</div>
                                    </div>` : ''}
                                </div>
                                <div class="bar-total">Total: ${total}</div>
                            </div>
                            `;
                        }).join('')}
                    </div>
                    <div class="bar-legend">
                        <div class="legend-item"><div class="legend-color legend-tp"></div>True Positives</div>
                        <div class="legend-item"><div class="legend-color legend-fp"></div>False Positives</div>
                    </div>
                </div>

                <!-- Overall TP/FP Distribution -->
                <div class="chart-container">
                    <div class="chart-title">Overall TP/FP Distribution</div>
                    <div class="pie-chart-visual">
                        <div class="pie-wrapper">
                            <svg class="pie-chart-svg" viewBox="0 0 42 42">
                                ${(() => {
                                    const total = rates.totalTP + rates.totalFP;
                                    if (total === 0) return '<circle cx="21" cy="21" r="15.915" fill="#e5e7eb"></circle>';
                                    
                                    const tpPercentage = (rates.totalTP / total) * 100;
                                    const circumference = 100;
                                    const tpOffset = 25; // Start from top
                                    const fpOffset = tpOffset - tpPercentage;
                                    
                                    return `
                                    <circle class="pie-segment pie-tp-segment" cx="21" cy="21" r="15.915"
                                        stroke-dasharray="${tpPercentage} ${circumference - tpPercentage}"
                                        stroke-dashoffset="${tpOffset}"></circle>
                                    <circle class="pie-segment pie-fp-segment" cx="21" cy="21" r="15.915"
                                        stroke-dasharray="${100 - tpPercentage} ${tpPercentage}"
                                        stroke-dashoffset="${fpOffset}"></circle>
                                    `;
                                })()}
                            </svg>
                            <div class="pie-center-text">
                                <div class="pie-total">${rates.totalTP + rates.totalFP}</div>
                                <div class="pie-subtitle">total matches</div>
                            </div>
                        </div>
                    </div>
                    <div class="pie-stats">
                        <div class="pie-item">
                            <div class="pie-color pie-tp"></div>
                            <div class="pie-text">
                                <div class="pie-value">${rates.totalTP}</div>
                                <div class="pie-label">True Positives</div>
                                <div class="pie-label">${rates.tpRate.toFixed(1)}% of total</div>
                            </div>
                        </div>
                        <div class="pie-item">
                            <div class="pie-color pie-fp"></div>
                            <div class="pie-text">
                                <div class="pie-value">${rates.totalFP}</div>
                                <div class="pie-label">False Positives</div>
                                <div class="pie-label">${rates.fpRate.toFixed(1)}% of total</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Confidence Distribution - Full width -->
            <div class="chart-container chart-full-width">
                <div class="chart-title">Confidence Distribution (True Positives Only)</div>
                <div class="histogram-chart">
                    <div class="histogram-bars">
                        ${Object.entries(confidenceRanges).map(([range, count]) => {
                            const maxCount = Math.max(...Object.values(confidenceRanges), 1);
                            const height = Math.max((count / maxCount * 120), count > 0 ? 20 : 0);
                            return `
                            <div class="histogram-bar" style="height: ${height}px;">
                                <div class="histogram-value">${count}</div>
                            </div>
                            `;
                        }).join('')}
                    </div>
                    <div class="histogram-labels">
                        ${Object.keys(confidenceRanges).map(range => `<div class="histogram-label">${range}</div>`).join('')}
                    </div>
                </div>
                <div class="histogram-summary">
                    Total TP samples: ${Object.values(confidenceRanges).reduce((sum, count) => sum + count, 0)}
                </div>
            </div>
        </div>

        <!-- PII Matches Details -->
        <div class="matches-section">
            <h2>🔍 Detected PII Matches</h2>
            ${totalMatches === 0 ? `
            <div style="text-align: center; padding: 60px; background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); border-radius: 12px; border: 2px solid #a7f3d0;">
                <h3 style="color: #059669; font-size: 1.8em; margin-bottom: 15px;">🎉 No PII Detected!</h3>
                <p style="color: #065f46; font-size: 1.1em;">Your file appears to be clean of personally identifiable information.</p>
            </div>
            ` : `
            <table class="matches-table">
                <thead>
                    <tr>
                        <th>First Name</th>
                        <th>Last Name</th>
                        <th>PII Type</th>
                        <th>De-identified Value</th>
                        <th>Method</th>
                        <th>Validation</th>
                        <th>Confidence</th>
                    </tr>
                </thead>
                <tbody>
                    ${enhancedMatches.map((match, index) => `
                    <tr>
                        <td><div class="deid-value">${match.firstName || 'John'}</div></td>
                        <td><div class="deid-value">${match.lastName || 'Doe'}</div></td>
                        <td><span class="type-badge type-${match.type?.toLowerCase().replace('_', '-') || 'unknown'}">${match.type?.replace('_', ' ') || 'UNKNOWN'}</span></td>
                        <td><div class="deid-value">${match.deidentified || match.value || '-'}</div></td>
                        <td><span class="method-badge method-${match.deidMethod || 'anonymize'}">${match.deidMethod === 'anonymize' ? '🎭 ANONYMIZE' : match.deidMethod === 'pseudonymize' ? '🔐 PSEUDONYMIZE' : match.deidMethod === 'redact' ? '❌ REDACT' : '❓ UNKNOWN'}</span></td>
                        <td><span class="validation-badge validation-${match.validationStatus === 'TP' ? 'tp' : match.validationStatus === 'FP' ? 'fp' : 'unknown'}">${match.validationStatus === 'TP' ? '✅ TRUE POSITIVE' : match.validationStatus === 'FP' ? '❌ FALSE POSITIVE' : '❓ UNKNOWN'}</span></td>
                        <td>
                            <div class="confidence-bar-small">
                                <div class="confidence-fill-small confidence-${match.confidence >= 0.8 ? 'high' : match.confidence >= 0.6 ? 'medium' : 'low'}" style="width: ${(match.confidence * 100).toFixed(0)}%"></div>
                            </div>
                            <span class="confidence-text">${(match.confidence * 100).toFixed(0)}%</span>
                        </td>
                    </tr>
                    `).join('')}
                </tbody>
            </table>
            `}
        </div>
    </div>
</body>
</html>`;
  };

  const handleDownload = async (type) => {
    if (!jobId || !result) return;

    try {
      setDownloading(type);
      
      let content;
      let blob;
      let filename;
      
      if (type === 'csv') {
        content = generateCSVData(result, enhancedMatches);
        blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        filename = `pii_analysis_${jobId}.csv`;
      } else if (type === 'pdf') {
        // Generate fast PDF with structured data
        const pdf = await generateFastPDF(result, enhancedMatches);
        const pdfBlob = pdf.output('blob');
        
        const url = window.URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `pii_analysis_report_${jobId}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
        
        setDownloading(null);
        return; // Exit early for PDF
      } else {
        content = `<html><body><h1>PII Analysis Report</h1><p>Job ID: ${jobId}</p></body></html>`;
        blob = new Blob([content], { type: 'text/html;charset=utf-8;' });
        filename = `pii_analysis_${jobId}.html`;
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(`Failed to generate ${type.toUpperCase()} download: ${err.message}`);
    } finally {
      setDownloading(null);
    }
  };

  useEffect(() => {
    if (!jobId) {
      navigate('/');
      return;
    }

    const fetchResult = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await apiClient.getJobStatus(jobId);
        
        if (response.status === 'failed') {
          setError(response.errorMessage || response.error || 'Job failed');
          setLoading(false);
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
  }, [jobId, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 py-8 px-4 transition-colors duration-200">
        <div className="max-w-6xl mx-auto">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl p-12">
            <div className="flex flex-col items-center justify-center space-y-6">
              <div className="relative">
                <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-100"></div>
                <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-blue-500 absolute top-0 left-0"></div>
              </div>
              <div className="text-center">
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Analyzing Your File</h2>
                <p className="text-gray-600 text-lg">
                  Our AI is scanning for PII patterns and applying de-identification...
                </p>
                <div className="mt-4 flex items-center justify-center space-x-2">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-100 dark:from-gray-900 dark:to-gray-800 py-8 px-4 transition-colors duration-200">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl p-12">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-red-100 mb-6">
                <svg className="h-8 w-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Processing Error</h2>
              <p className="text-gray-600 mb-8 text-lg">{error}</p>
              <div className="flex justify-center space-x-4">
                <Link
                  to="/"
                  className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700 transition-colors duration-200"
                >
                  <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18" />
                  </svg>
                  Try Again
                </Link>
                <button 
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center px-6 py-3 border border-gray-300 dark:border-gray-600 text-base font-medium rounded-lg text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200"
                >
                  <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Refresh
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 dark:from-gray-900 dark:to-gray-800 py-8 px-4 transition-colors duration-200">
        <div className="max-w-6xl mx-auto">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl p-8">
            <div className="text-center text-gray-500">
              <svg className="mx-auto h-12 w-12 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-lg">No results found for this job.</p>
              <Link to="/" className="mt-4 inline-flex items-center text-blue-600 hover:text-blue-700">
                ← Back to Upload
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 dark:from-gray-900 dark:to-gray-800 py-8 px-4 transition-colors duration-200">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Enhanced Header with Gradient */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 overflow-hidden">
          <div className="px-8 py-6 bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-700 dark:to-indigo-700">
            <div className="flex justify-between items-center">
              <div className="text-white">
                <h1 className="text-3xl font-bold mb-2 flex items-center">
                  <svg className="h-8 w-8 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.586-3.586a2 2 0 112.828 2.828l-4.829 4.828L7 9.172l4.586-4.586z" />
                  </svg>
                  PII Scan Results
                </h1>
                <div className="flex items-center space-x-6 text-blue-100">
                  <div className="flex items-center">
                    <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012-2" />
                    </svg>
                    Job ID: <span className="font-mono font-medium">{result.jobId}</span>
                  </div>
                  <div className="flex items-center">
                    <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Completed: {new Date().toLocaleString()}
                  </div>
                  {result.fileName && (
                    <div className="flex items-center">
                      <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      File: <span className="font-medium">{result.fileName}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex space-x-3">
                <ThemeToggle />
                <Link
                  to={`/analysis/${jobId}`}
                  className="inline-flex items-center px-4 py-2 border border-white/20 text-sm font-medium rounded-lg text-white bg-white/10 hover:bg-white/20 backdrop-blur-sm transition-all duration-200"
                >
                  <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  Analytics Dashboard
                </Link>
                <Link
                  to="/"
                  className="inline-flex items-center px-4 py-2 border border-white/20 text-sm font-medium rounded-lg text-white bg-white/10 hover:bg-white/20 backdrop-blur-sm transition-all duration-200"
                >
                  <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  New Scan
                </Link>
              </div>
            </div>
          </div>

          {/* Enhanced Summary Stats Dashboard */}
          <div className="px-8 py-6 bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-6 flex items-center">
              <svg className="h-5 w-5 mr-2 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              Scan Overview
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
              <div className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md border border-blue-100 dark:border-blue-800 hover:shadow-lg transition-all duration-200 hover:scale-105">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-blue-100 dark:bg-blue-800 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012-2" />
                      </svg>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="text-3xl font-bold text-blue-600 dark:text-blue-400">{result.summary?.totalMatches || enhancedMatches.length}</div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-300">Total Matches</div>
                  </div>
                </div>
              </div>
              
              <div className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md border border-green-100 dark:border-green-800 hover:shadow-lg transition-all duration-200 hover:scale-105">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-green-100 dark:bg-green-800 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="text-3xl font-bold text-green-600 dark:text-green-400">
                      {enhancedMatches.filter(m => m.validationStatus === 'TP').length}
                    </div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-300">True Positives</div>
                  </div>
                </div>
              </div>
              
              <div className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md border border-red-100 dark:border-red-800 hover:shadow-lg transition-all duration-200 hover:scale-105">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-red-100 dark:bg-red-800 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="text-3xl font-bold text-red-600 dark:text-red-400">
                      {enhancedMatches.filter(m => m.validationStatus === 'FP').length}
                    </div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-300">False Positives</div>
                  </div>
                </div>
              </div>
              
              <div className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md border border-indigo-100 dark:border-indigo-800 hover:shadow-lg transition-all duration-200 hover:scale-105">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-800 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-indigo-600 dark:text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a1.994 1.994 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400">
                      {result.piiMatches ? new Set(result.piiMatches.map(m => m.type)).size : 0}
                    </div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-300">PII Types</div>
                  </div>
                </div>
              </div>
              
              <div className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md border border-yellow-100 dark:border-yellow-800 hover:shadow-lg transition-all duration-200 hover:scale-105">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-yellow-100 dark:bg-yellow-800 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-yellow-600 dark:text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="text-3xl font-bold text-yellow-600 dark:text-yellow-400">
                      {enhancedMatches.length > 0 ? 
                        `${((enhancedMatches.filter(m => m.validationStatus === 'TP').length / enhancedMatches.length) * 100).toFixed(1)}%` : 
                        'N/A'}
                    </div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-300">Accuracy Rate</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Enhanced Download Actions */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700">
          <div className="px-8 py-6 border-b border-gray-200 dark:border-gray-600">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center">
              <svg className="h-5 w-5 mr-2 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Export Results
            </h3>
            <p className="text-gray-600 dark:text-gray-300 mt-1">Download your PII analysis results in multiple formats</p>
          </div>
          <div className="px-8 py-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <button
                onClick={() => handleDownload('csv')}
                disabled={downloading === 'csv'}
                className="group relative flex items-center justify-center px-6 py-4 border border-green-200 text-base font-medium rounded-xl text-green-700 bg-green-50 hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 hover:shadow-md hover:scale-105"
              >
                <div className="flex items-center">
                  {downloading === 'csv' ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-2 border-green-300 border-t-green-600 mr-3"></div>
                      Generating CSV...
                    </>
                  ) : (
                    <>
                      <svg className="h-6 w-6 mr-3 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <div>
                        <div className="font-semibold">Download CSV Report</div>
                        <div className="text-xs text-green-600 mt-1">Excel Compatible • Data Analysis Ready</div>
                      </div>
                    </>
                  )}
                </div>
              </button>

              <button
                onClick={() => handleDownload('pdf')}
                disabled={downloading === 'pdf'}
                className="group relative flex items-center justify-center px-6 py-4 border border-blue-200 dark:border-blue-600 text-base font-medium rounded-xl text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-800/30 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 hover:shadow-md hover:scale-105"
              >
                <div className="flex items-center">
                  {downloading === 'pdf' ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-300 border-t-blue-600 mr-3"></div>
                      Generating PDF...
                    </>
                  ) : (
                    <>
                      <svg className="h-6 w-6 mr-3 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012-2" />
                      </svg>
                      <div>
                        <div className="font-semibold">Download PDF Report</div>
                        <div className="text-xs text-blue-600 mt-1">Print Ready • Professional Format</div>
                      </div>
                    </>
                  )}
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* PII Matches Results */}
        {enhancedMatches.length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-green-200 dark:border-green-600 p-12 text-center">
            <div className="flex justify-center mb-6">
              <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
                <svg className="h-10 w-10 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
            <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-3">🎉 No PII Detected!</h3>
            <p className="text-gray-600 dark:text-gray-300 mb-8 text-lg">Your file appears to be clean of personally identifiable information.</p>
            <div className="flex justify-center space-x-4">
              <Link 
                to="/" 
                className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-lg text-white bg-green-600 hover:bg-green-700 transition-colors duration-200"
              >
                <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Upload Another File
              </Link>
              <Link 
                to={`/analysis/${jobId}`}
                className="inline-flex items-center px-6 py-3 border border-gray-300 dark:border-gray-600 text-base font-medium rounded-lg text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200"
              >
                <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                View Analytics
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700 overflow-hidden">
            <div className="px-8 py-6 border-b border-gray-200 dark:border-gray-600 bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center">
                    <svg className="h-6 w-6 mr-2 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012-2" />
                    </svg>
                    Detected PII Matches ({enhancedMatches.length})
                  </h2>
                  <p className="text-gray-600 dark:text-gray-300 mt-1">Review and validate the PII detections below</p>
                </div>
                <div className="flex items-center space-x-4">
                  <div className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="inline-flex items-center">
                      <div className="w-3 h-3 bg-green-400 rounded-full mr-2"></div>
                      High Confidence (≥80%)
                    </span>
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="inline-flex items-center">
                      <div className="w-3 h-3 bg-yellow-400 rounded-full mr-2"></div>
                      Medium (60-79%)
                    </span>
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="inline-flex items-center">
                      <div className="w-3 h-3 bg-red-400 rounded-full mr-2"></div>
                      Low (&lt;60%)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Enhanced Table */}
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-600">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">First Name</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Last Name</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">PII Type</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Original Value</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">De-identified Value</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Method</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Validation</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Confidence</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-600">
                  {currentMatches.map((match, index) => (
                    <tr key={match.id} className="hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors duration-150">
                      {/* First Name */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-mono text-gray-900 dark:text-gray-100 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-700">
                          {match.firstName || 'John'}
                        </div>
                      </td>

                      {/* Last Name */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-mono text-gray-900 dark:text-gray-100 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-700">
                          {match.lastName || 'Doe'}
                        </div>
                      </td>

                      {/* PII Type */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-medium text-gray-900 dark:text-gray-100 bg-purple-50 dark:bg-purple-900/30 px-3 py-2 rounded-lg border border-purple-200 dark:border-purple-700">
                          {match.type || 'UNKNOWN'}
                        </div>
                      </td>

                      {/* Original Value */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-mono text-gray-900 dark:text-gray-100 bg-orange-50 dark:bg-orange-900/30 px-3 py-2 rounded-lg border border-orange-200 dark:border-orange-700">
                          {match.original || '-'}
                        </div>
                      </td>

                      {/* De-identified Value */}
                      <td className="px-6 py-4">
                        <div className="text-sm font-mono text-gray-900 dark:text-gray-100 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-700">
                          {match.deidentified || '-'}
                        </div>
                      </td>

                      {/* De-identification Method */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${
                          match.deidMethod === 'anonymize' ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-600' :
                          match.deidMethod === 'pseudonymize' ? 'bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-600' :
                          match.deidMethod === 'redact' ? 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-600' :
                          'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-600'
                        }`}>
                          {match.deidMethod === 'anonymize' ? '🎭 ANONYMIZE' :
                           match.deidMethod === 'pseudonymize' ? '🔐 PSEUDONYMIZE' :
                           match.deidMethod === 'redact' ? '❌ REDACT' :
                           `❓ ${(match.deidMethod || 'UNKNOWN').toUpperCase()}`}
                        </span>
                      </td>

                      {/* Validation Status */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                          match.validationStatus === 'TP' ? 'bg-green-100 text-green-800 border border-green-200' :
                          match.validationStatus === 'FP' ? 'bg-red-100 text-red-800 border border-red-200' :
                          'bg-gray-100 text-gray-800 border border-gray-200'
                        }`}>
                          {match.validationStatus === 'TP' ? '✅ TRUE POSITIVE' : 
                           match.validationStatus === 'FP' ? '❌ FALSE POSITIVE' : 
                           '❓ UNKNOWN'}
                        </span>
                      </td>

                      {/* Enhanced Confidence Display */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center space-x-3">
                          <div className="flex-1">
                            <div className="flex items-center">
                              <div className="w-full bg-gray-200 rounded-full h-2 mr-3">
                                <div 
                                  className={`h-2 rounded-full transition-all duration-300 ${
                                    match.confidence >= 0.8 ? 'bg-green-500' :
                                    match.confidence >= 0.6 ? 'bg-yellow-500' :
                                    'bg-red-500'
                                  }`}
                                  style={{ width: `${(match.confidence * 100).toFixed(0)}%` }}
                                ></div>
                              </div>
                              <span 
                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold cursor-help ${
                                  match.confidence >= 0.8 ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300' :
                                  match.confidence >= 0.6 ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300' :
                                  'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'
                                }`}
                                title={match.tooltip}
                              >
                                {(match.confidence * 100).toFixed(0)}%
                                {match.badges.map((badge, i) => (
                                  <span key={i} className="ml-1 text-xs">
                                    {badge}
                                  </span>
                                ))}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="px-8 py-6 border-t border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700">
              <div className="flex flex-col sm:flex-row justify-between items-center space-y-4 sm:space-y-0">
                {/* Results info and items per page */}
                <div className="flex flex-col sm:flex-row items-center space-y-2 sm:space-y-0 sm:space-x-4">
                  <div className="text-sm text-gray-700 dark:text-gray-300">
                    Showing {startIndex + 1}-{Math.min(endIndex, totalItems)} of {totalItems} results
                  </div>
                  <div className="flex items-center space-x-2">
                    <label className="text-sm text-gray-700 dark:text-gray-300">Show:</label>
                    <select
                      value={itemsPerPage}
                      onChange={(e) => handleItemsPerPageChange(Number(e.target.value))}
                      className="border border-gray-300 dark:border-gray-600 rounded-md px-3 py-1 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                    <span className="text-sm text-gray-700 dark:text-gray-300">per page</span>
                  </div>
                </div>

                {/* Pagination buttons */}
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => goToPage(1)}
                    disabled={currentPage === 1}
                    className="px-3 py-2 text-sm font-medium text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
                  >
                    First
                  </button>
                  <button
                    onClick={goToPrevPage}
                    disabled={currentPage === 1}
                    className="px-3 py-2 text-sm font-medium text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>

                  {/* Page numbers */}
                  <div className="flex space-x-1">
                    {(() => {
                      const pages = [];
                      const maxVisiblePages = 5;
                      let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
                      let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
                      
                      // Adjust startPage if we're near the end
                      if (endPage - startPage + 1 < maxVisiblePages) {
                        startPage = Math.max(1, endPage - maxVisiblePages + 1);
                      }

                      for (let i = startPage; i <= endPage; i++) {
                        pages.push(
                          <button
                            key={i}
                            onClick={() => goToPage(i)}
                            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors duration-200 ${
                              i === currentPage
                                ? 'bg-blue-600 text-white border border-blue-600'
                                : 'text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                            }`}
                          >
                            {i}
                          </button>
                        );
                      }
                      return pages;
                    })()}
                  </div>

                  <button
                    onClick={goToNextPage}
                    disabled={currentPage === totalPages}
                    className="px-3 py-2 text-sm font-medium text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <button
                    onClick={() => goToPage(totalPages)}
                    disabled={currentPage === totalPages}
                    className="px-3 py-2 text-sm font-medium text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
                  >
                    Last
                  </button>
                </div>
              </div>
            </div>

            {/* Enhanced Table Information Footer */}
            <div className="px-8 py-6 border-t border-gray-200 dark:border-gray-600 bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-700">
              <div className="text-sm text-gray-700 dark:text-gray-300">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-3 flex items-center">
                  <svg className="h-4 w-4 mr-2 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Understanding the Results
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex items-start">
                      <div className="w-2 h-2 bg-blue-500 rounded-full mt-2 mr-3 flex-shrink-0"></div>
                      <div>
                        <strong>De-identified Value:</strong> The replacement value in the cleaned file
                      </div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-2 h-2 bg-green-500 rounded-full mt-2 mr-3 flex-shrink-0"></div>
                      <div>
                        <strong>Method:</strong> Anonymization technique used (Anonymize/Pseudonymize/Redact)
                      </div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-2 h-2 bg-purple-500 rounded-full mt-2 mr-3 flex-shrink-0"></div>
                      <div>
                        <strong>Method:</strong> ANONYMIZE (partial), REDACT (remove), PSEUDONYMIZE (replace)
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-start">
                      <div className="w-2 h-2 bg-yellow-500 rounded-full mt-2 mr-3 flex-shrink-0"></div>
                      <div>
                        <strong>Validation:</strong> Algorithm-verified accuracy (TP = valid, FP = false positive)
                      </div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-2 h-2 bg-red-500 rounded-full mt-2 mr-3 flex-shrink-0"></div>
                      <div>
                        <strong>Confidence:</strong> AI certainty enhanced by validation checks (Luhn, Verhoeff, format)
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ResultsPage;

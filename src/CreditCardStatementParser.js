import React, { useState, useEffect } from 'react';
import { Upload, FileText, CreditCard, Calendar, DollarSign, Hash, AlertCircle } from 'lucide-react';

const CreditCardStatementParser = () => {
  const [file, setFile] = useState(null);
  const [extractedData, setExtractedData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [rawText, setRawText] = useState('');
  const [pako, setPako] = useState(null);
  const [pdfjsLib, setPdfjsLib] = useState(null);

  useEffect(() => {
    // Load pako for decompression
    const pakoScript = document.createElement('script');
    pakoScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js';
    pakoScript.onload = () => setPako(window.pako);
    document.head.appendChild(pakoScript);

    // Load PDF.js for better PDF parsing
    const pdfjsScript = document.createElement('script');
    pdfjsScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    pdfjsScript.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      setPdfjsLib(window.pdfjsLib);
    };
    document.head.appendChild(pdfjsScript);
  }, []);

  const parseStatement = (text) => {
    const normalizedText = text.replace(/\s+/g, ' ').trim();
    
    let issuer = 'Unknown';
    // Indian banks
    if (normalizedText.match(/HDFC\s*Bank/i)) issuer = 'HDFC Bank';
    else if (normalizedText.match(/ICICI\s*Bank/i)) issuer = 'ICICI Bank';
    else if (normalizedText.match(/SBI|State\s*Bank\s*of\s*India/i)) issuer = 'SBI';
    else if (normalizedText.match(/Axis\s*Bank/i)) issuer = 'Axis Bank';
    else if (normalizedText.match(/Kotak\s*Mahindra/i)) issuer = 'Kotak Mahindra';
    else if (normalizedText.match(/IndusInd\s*Bank/i)) issuer = 'IndusInd Bank';
    else if (normalizedText.match(/Yes\s*Bank/i)) issuer = 'Yes Bank';
    // US banks
    else if (normalizedText.match(/American\s*Express|AMEX/i)) issuer = 'American Express';
    else if (normalizedText.match(/Chase|JPMorgan|J\.P\.\s*Morgan/i)) issuer = 'Chase';
    else if (normalizedText.match(/Citibank|Citi(?!\s*zen)/i)) issuer = 'Citibank';
    else if (normalizedText.match(/Capital\s*One/i)) issuer = 'Capital One';
    else if (normalizedText.match(/Bank\s*of\s*America|BofA|BOA/i)) issuer = 'Bank of America';
    else if (normalizedText.match(/Wells\s*Fargo/i)) issuer = 'Wells Fargo';
    else if (normalizedText.match(/Discover/i)) issuer = 'Discover';
    else if (normalizedText.match(/US\s*Bank/i)) issuer = 'US Bank';

    const data = {
      issuer,
      cardLastFour: extractCardLastFour(normalizedText),
      statementDate: extractStatementDate(normalizedText),
      paymentDueDate: extractPaymentDueDate(normalizedText),
      totalBalance: extractTotalBalance(normalizedText),
      minimumPayment: extractMinimumPayment(normalizedText)
    };

    return data;
  };

  const extractCardLastFour = (text) => {
    const patterns = [
      // Standard formats with X's or *'s
      /card\s*(?:number|no\.?|#):?\s*[xX*\-\s]*(\d{4})/i,
      /account\s*(?:number|no\.?|#):?\s*[xX*\-\s]*(\d{4})/i,
      
      // XXXX-XXXX-XXXX-4582 format
      /[xX*]{4}[\s\-][xX*]{4}[\s\-][xX*]{4}[\s\-](\d{4})/i,
      
      // Ending in format
      /(?:ending\s*(?:in|with)|last\s*4):?\s*[*xX\-]{0,4}[\s\-]*(\d{4})/i,
      
      // Just X's followed by 4 digits
      /[*xX]{12,16}[\s\-]*(\d{4})/,
      
      // Full card number format
      /\d{4}[\s\-]+\d{4}[\s\-]+\d{4}[\s\-]+(\d{4})/,
      
      // Account ending in
      /account\s*ending\s*(?:in|with)\s*(\d{4})/i,
      
      // Card number with just the last 4 visible
      /card\s*number:?\s*[^\d]*(\d{4})(?!\d)/i,
      /account\s*number:?\s*[^\d]*(\d{4})(?!\d)/i,
      
      // Generic: any sequence of X/x/* followed by 4 digits
      /[xX*]{4,}\s*(\d{4})\b/,
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
    
    // Last resort: look for "Card No." or "Card Number" and grab the next 4 digits
    const cardNoMatch = text.match(/card\s*(?:no\.?|number):?\s*[^\d]{0,20}(\d{4})/i);
    if (cardNoMatch && cardNoMatch[1]) {
      return cardNoMatch[1];
    }
    
    return 'Not found';
  };

  const extractStatementDate = (text) => {
    const patterns = [
      // DD/MM/YYYY format (Indian)
      /statement\s*date:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /closing\s*date:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /date\s*of\s*statement:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      // MM/DD/YYYY format (US)
      /statement\s*(?:closing\s*)?date:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /statement\s*period.*?(?:to|through)\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /billing\s*(?:cycle|period).*?(?:to|through)\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /statement\s*date:?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i,
      /closing\s*date:?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i,
      /statement\s*closing:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
    return 'Not found';
  };

  const extractPaymentDueDate = (text) => {
    const patterns = [
      // Generic patterns
      /payment\s*due\s*(?:date|by)?:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /due\s*date:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /pay(?:ment)?\s*by:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
      /payment\s*due\s*(?:date|by)?:?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i,
      /due\s*date:?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i,
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
    return 'Not found';
  };

  const extractTotalBalance = (text) => {
    const patterns = [
      // Indian format (Rs. or ₹)
      /total\s*amount\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /amount\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /total\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /outstanding\s*(?:amount|balance):?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      // US format ($)
      /new\s*balance:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /total\s*(?:amount\s*)?(?:due|balance):?\s*\$?\s*([\d,]+\.\d{2})/i,
      /current\s*balance:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /balance\s*(?:due|owed)?:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /amount\s*(?:you\s*)?owe:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /total\s*new\s*balance:?\s*\$?\s*([\d,]+\.\d{2})/i,
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        // Detect currency
        const isRupee = text.substring(Math.max(0, match.index - 20), match.index + 50).match(/Rs\.?|₹/i);
        return isRupee ? `Rs. ${match[1]}` : `${match[1]}`;
      }
    }
    return 'Not found';
  };

  const extractMinimumPayment = (text) => {
    const patterns = [
      // Indian format (Rs. or ₹)
      /minimum\s*(?:amount|payment)\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /minimum\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /min\.?\s*(?:amount|payment)\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      /min\.?\s*due:?\s*(?:Rs\.?|₹)\s*([\d,]+\.?\d*)/i,
      // US format ($)
      /minimum\s*payment\s*due:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /minimum\s*(?:amount\s*)?due:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /min(?:imum)?\s*pay(?:ment)?:?\s*\$?\s*([\d,]+\.\d{2})/i,
      /minimum\s*you\s*must\s*pay:?\s*\$?\s*([\d,]+\.\d{2})/i,
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        // Detect currency
        const isRupee = text.substring(Math.max(0, match.index - 20), match.index + 50).match(/Rs\.?|₹/i);
        return isRupee ? `Rs. ${match[1]}` : `${match[1]}`;
      }
    }
    return 'Not found';
  };

  const handleFileUpload = async (event) => {
    const uploadedFile = event.target.files[0];
    if (!uploadedFile) return;

    if (uploadedFile.type !== 'application/pdf') {
      setError('Please upload a PDF file');
      return;
    }

    if (!pako || !pdfjsLib) {
      setError('PDF libraries are still loading. Please try again in a moment.');
      return;
    }

    setFile(uploadedFile);
    setLoading(true);
    setError(null);
    setExtractedData(null);
    setRawText('');

    try {
      const arrayBuffer = await uploadedFile.arrayBuffer();
      
      // Try PDF.js first (more reliable)
      let text = '';
      try {
        text = await extractTextWithPDFJS(arrayBuffer);
      } catch (pdfJsError) {
        console.warn('PDF.js extraction failed, falling back to custom parser:', pdfJsError);
        // Fallback to custom parser
        text = await extractTextFromPDF(arrayBuffer);
      }
      
      setRawText(text);
      
      if (!text || text.trim().length < 50) {
        setError(`Could not extract sufficient text from PDF (extracted ${text.length} characters). The file might be scanned/image-based or encrypted. Check the debug section below to see what was extracted.`);
        // Still show what we extracted
        setExtractedData({
          issuer: 'Unknown',
          cardLastFour: 'Not found',
          statementDate: 'Not found',
          paymentDueDate: 'Not found',
          totalBalance: 'Not found',
          minimumPayment: 'Not found'
        });
        return;
      }

      const parsed = parseStatement(text);
      setExtractedData(parsed);
    } catch (err) {
      setError(`Failed to parse PDF: ${err.message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const extractTextWithPDFJS = async (arrayBuffer) => {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');
      fullText += pageText + ' ';
    }

    return fullText.trim();
  };

  const extractTextFromPDF = async (arrayBuffer) => {
    const uint8Array = new Uint8Array(arrayBuffer);
    const pdfText = new TextDecoder('latin1').decode(uint8Array);
    
    let extractedText = '';
    
    // Find all stream objects with improved regex
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    
    while ((match = streamRegex.exec(pdfText)) !== null) {
      try {
        // Look back to find the object dictionary
        let objStart = pdfText.lastIndexOf('<<', match.index);
        let objEnd = match.index;
        
        // Find the matching >> for the <<
        let depth = 0;
        for (let i = objStart; i < match.index; i++) {
          if (pdfText[i] === '<' && pdfText[i + 1] === '<') {
            depth++;
            i++;
          } else if (pdfText[i] === '>' && pdfText[i + 1] === '>') {
            depth--;
            if (depth === 0) {
              objEnd = i + 2;
              break;
            }
            i++;
          }
        }
        
        const objectDict = pdfText.substring(objStart, objEnd);
        
        // Calculate the actual stream start and end positions in bytes
        const streamStartMarker = pdfText.indexOf('stream', objEnd);
        let streamDataStart = streamStartMarker + 6; // length of 'stream'
        
        // Skip \r\n or \n after 'stream'
        if (pdfText[streamDataStart] === '\r') streamDataStart++;
        if (pdfText[streamDataStart] === '\n') streamDataStart++;
        
        const endstreamPos = pdfText.indexOf('endstream', streamDataStart);
        let streamDataEnd = endstreamPos;
        
        // Skip \r\n or \n before 'endstream'
        if (pdfText[streamDataEnd - 1] === '\n') streamDataEnd--;
        if (pdfText[streamDataEnd - 1] === '\r') streamDataEnd--;
        
        const streamData = uint8Array.slice(streamDataStart, streamDataEnd);
        
        if (objectDict.includes('/FlateDecode')) {
          try {
            // Decompress using pako
            const decompressed = pako.inflate(streamData);
            const decompressedText = new TextDecoder('latin1').decode(decompressed);
            
            // Extract text commands from decompressed stream
            const textContent = extractTextFromStream(decompressedText);
            extractedText += textContent + ' ';
          } catch (e) {
            console.warn('Failed to decompress stream:', e);
          }
        } else {
          // Uncompressed stream
          const streamContent = new TextDecoder('latin1').decode(streamData);
          const textContent = extractTextFromStream(streamContent);
          extractedText += textContent + ' ';
        }
      } catch (e) {
        console.warn('Error processing stream:', e);
      }
    }
    
    // If no text extracted from streams, try to extract from raw PDF content
    if (extractedText.trim().length < 50) {
      console.warn('Limited text from streams, trying alternative extraction...');
      
      // Try to find text in parentheses (common in PDF text objects)
      const textMatches = pdfText.match(/\(([^)]{2,})\)/g);
      if (textMatches) {
        textMatches.forEach(match => {
          const text = match.slice(1, -1)
            .replace(/\\n/g, ' ')
            .replace(/\\r/g, ' ')
            .replace(/\\\(/g, '(')
            .replace(/\\\)/g, ')')
            .replace(/\\\\/g, '\\');
          extractedText += text + ' ';
        });
      }
    }
    
    // Clean up text
    extractedText = extractedText
      .replace(/\s+/g, ' ')
      .trim();
    
    return extractedText;
  };

  const extractTextFromStream = (stream) => {
    let text = '';
    
    // Extract text from Tj operator (show text)
    const tjMatches = stream.match(/\(([^)]*)\)\s*Tj/g);
    if (tjMatches) {
      tjMatches.forEach(match => {
        const content = match.match(/\(([^)]*)\)/)?.[1];
        if (content) text += content + ' ';
      });
    }
    
    // Extract text from TJ operator (show text with positioning)
    const tjArrayMatches = stream.match(/\[(.*?)\]\s*TJ/g);
    if (tjArrayMatches) {
      tjArrayMatches.forEach(match => {
        const content = match.match(/\[(.*?)\]/)?.[1];
        if (content) {
          const texts = content.match(/\(([^)]*)\)/g);
          if (texts) {
            texts.forEach(t => {
              const cleanText = t.replace(/[()]/g, '');
              text += cleanText + ' ';
            });
          }
        }
      });
    }
    
    // Extract text from ' operator (move and show)
    const quoteMatches = stream.match(/\(([^)]*)\)\s*'/g);
    if (quoteMatches) {
      quoteMatches.forEach(match => {
        const content = match.match(/\(([^)]*)\)/)?.[1];
        if (content) text += content + ' ';
      });
    }
    
    return text;
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.iconWrapper}>
            <CreditCard size={48} color="#4F46E5" />
          </div>
          <h1 style={styles.title}>Credit Card Statement Parser</h1>
          <p style={styles.subtitle}>Upload your PDF statement to extract key information</p>
        </div>

        {/* Upload Section */}
        <div style={styles.uploadSection}>
          <label style={styles.uploadLabel}>
            <div style={styles.uploadContent}>
              <Upload size={48} color="#6366F1" style={{ marginBottom: '16px' }} />
              <p style={styles.uploadText}>
                <strong>Click to upload</strong> or drag and drop
              </p>
              <p style={styles.uploadSubtext}>PDF credit card statements</p>
              {file && (
                <p style={styles.fileName}>Selected: {file.name}</p>
              )}
            </div>
            <input
              type="file"
              style={styles.fileInput}
              accept=".pdf"
              onChange={handleFileUpload}
            />
          </label>
        </div>

        {/* Loading State */}
        {loading && (
          <div style={styles.loadingContainer}>
            <div style={styles.spinner}></div>
            <p style={styles.loadingText}>Parsing statement...</p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div style={styles.errorBox}>
            <div style={styles.errorContent}>
              <AlertCircle size={20} color="#DC2626" style={{ marginTop: '2px', marginRight: '12px', flexShrink: 0 }} />
              <div>
                <h3 style={styles.errorTitle}>Error</h3>
                <p style={styles.errorMessage}>{error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Extracted Data */}
        {extractedData && (
          <div style={styles.resultsContainer}>
            <h2 style={styles.resultsTitle}>
              <FileText size={24} color="#4F46E5" style={{ marginRight: '8px' }} />
              Extracted Information
            </h2>
            
            <div style={styles.dataGrid}>
              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <CreditCard size={20} color="#4F46E5" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Card Issuer</span>
                </div>
                <p style={styles.dataValue}>{extractedData.issuer}</p>
              </div>

              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <Hash size={20} color="#4F46E5" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Card Last 4 Digits</span>
                </div>
                <p style={styles.dataValue}>{extractedData.cardLastFour}</p>
              </div>

              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <Calendar size={20} color="#4F46E5" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Statement Date</span>
                </div>
                <p style={styles.dataValue}>{extractedData.statementDate}</p>
              </div>

              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <Calendar size={20} color="#DC2626" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Payment Due Date</span>
                </div>
                <p style={styles.dataValue}>{extractedData.paymentDueDate}</p>
              </div>

              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <DollarSign size={20} color="#059669" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Total Balance</span>
                </div>
                <p style={styles.dataValue}>{extractedData.totalBalance}</p>
              </div>

              <div style={styles.dataItem}>
                <div style={styles.dataHeader}>
                  <DollarSign size={20} color="#EA580C" style={{ marginRight: '8px' }} />
                  <span style={styles.dataLabel}>Minimum Payment</span>
                </div>
                <p style={styles.dataValue}>{extractedData.minimumPayment}</p>
              </div>
            </div>
          </div>
        )}

        {/* Supported Issuers */}
        <div style={styles.footer}>
          <h3 style={styles.footerTitle}>Supported Issuers:</h3>
          <div style={styles.badgeContainer}>
            {['HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank', 'American Express', 'Chase', 'Citibank'].map(issuer => (
              <span key={issuer} style={styles.badge}>{issuer}</span>
            ))}
          </div>
          <p style={styles.note}>
            <strong>Note:</strong> This parser supports both Indian (Rs.) and US ($) credit card statements. 
            It handles compressed PDFs using FlateDecode. For best results, use text-based PDFs (not scanned images).
          </p>
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)',
    padding: '32px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },
  card: {
    maxWidth: '900px',
    margin: '0 auto',
    backgroundColor: 'white',
    borderRadius: '16px',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    padding: '32px'
  },
  header: {
    textAlign: 'center',
    marginBottom: '32px'
  },
  iconWrapper: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: '16px'
  },
  title: {
    fontSize: '30px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '8px',
    margin: '0 0 8px 0'
  },
  subtitle: {
    fontSize: '16px',
    color: '#6B7280',
    margin: 0
  },
  uploadSection: {
    marginBottom: '32px'
  },
  uploadLabel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '256px',
    border: '2px dashed #A5B4FC',
    borderRadius: '12px',
    cursor: 'pointer',
    backgroundColor: '#EEF2FF',
    transition: 'background-color 0.2s',
  },
  uploadContent: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: '20px',
    paddingBottom: '24px'
  },
  uploadText: {
    marginBottom: '8px',
    fontSize: '14px',
    color: '#374151',
    margin: '0 0 8px 0'
  },
  uploadSubtext: {
    fontSize: '12px',
    color: '#6B7280',
    margin: 0
  },
  fileName: {
    marginTop: '16px',
    fontSize: '14px',
    color: '#4F46E5',
    fontWeight: '500',
    margin: '16px 0 0 0'
  },
  fileInput: {
    display: 'none'
  },
  loadingContainer: {
    textAlign: 'center',
    padding: '32px 0'
  },
  spinner: {
    display: 'inline-block',
    width: '48px',
    height: '48px',
    border: '4px solid #E0E7FF',
    borderTopColor: '#4F46E5',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite'
  },
  loadingText: {
    marginTop: '16px',
    color: '#6B7280',
    margin: '16px 0 0 0'
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    border: '1px solid #FECACA',
    borderRadius: '8px',
    padding: '16px',
    marginBottom: '24px'
  },
  errorContent: {
    display: 'flex',
    alignItems: 'flex-start'
  },
  errorTitle: {
    fontSize: '14px',
    fontWeight: '500',
    color: '#991B1B',
    margin: '0 0 4px 0'
  },
  errorMessage: {
    fontSize: '14px',
    color: '#B91C1C',
    margin: '4px 0 0 0'
  },
  resultsContainer: {
    background: 'linear-gradient(135deg, #EEF2FF 0%, #F3E8FF 100%)',
    borderRadius: '12px',
    padding: '24px'
  },
  resultsTitle: {
    fontSize: '20px',
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: '24px',
    display: 'flex',
    alignItems: 'center',
    margin: '0 0 24px 0'
  },
  dataGrid: {
    display: 'grid',
    gap: '16px'
  },
  dataItem: {
    backgroundColor: 'white',
    borderRadius: '8px',
    padding: '16px',
    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)'
  },
  dataHeader: {
    display: 'flex',
    alignItems: 'center',
    marginBottom: '8px'
  },
  dataLabel: {
    fontSize: '14px',
    fontWeight: '500',
    color: '#6B7280'
  },
  dataValue: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#111827',
    margin: 0
  },
  debugSection: {
    marginTop: '24px',
    backgroundColor: 'white',
    borderRadius: '8px',
    padding: '16px'
  },
  debugSummary: {
    cursor: 'pointer',
    fontWeight: '500',
    color: '#4F46E5',
    marginBottom: '8px'
  },
  debugText: {
    fontSize: '12px',
    color: '#374151',
    backgroundColor: '#F9FAFB',
    padding: '12px',
    borderRadius: '4px',
    overflow: 'auto',
    maxHeight: '300px',
    whiteSpace: 'pre-wrap',
    wordWrap: 'break-word'
  },
  footer: {
    marginTop: '32px',
    paddingTop: '24px',
    borderTop: '1px solid #E5E7EB'
  },
  footerTitle: {
    fontSize: '14px',
    fontWeight: '500',
    color: '#374151',
    marginBottom: '12px',
    margin: '0 0 12px 0'
  },
  badgeContainer: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '16px'
  },
  badge: {
    padding: '6px 12px',
    backgroundColor: '#EEF2FF',
    color: '#4338CA',
    borderRadius: '20px',
    fontSize: '14px'
  },
  note: {
    fontSize: '13px',
    color: '#6B7280',
    margin: '16px 0 0 0',
    lineHeight: '1.5'
  }
};

const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(styleSheet);

export default CreditCardStatementParser;
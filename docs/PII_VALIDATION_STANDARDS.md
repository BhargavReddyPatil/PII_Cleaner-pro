# PII Validation Standards

## Overview
This document defines the comprehensive validation standards and confidence calculation methodologies used in the PII Cleaner application for detecting and validating Personally Identifiable Information.

## Validation Hierarchy

### Level 1: Format Validation
Basic pattern matching and format compliance checking.

### Level 2: Mathematical Validation  
Algorithm-based validation using checksums and mathematical proofs.

### Level 3: Context Validation
Surrounding text analysis and semantic validation.

### Level 4: Cross-Reference Validation
External database lookups and comprehensive verification.

## Detailed Validation Standards by PII Type

### Credit Card Number Validation

#### Format Validation
```regex
Visa: ^4[0-9]{12}(?:[0-9]{3})?$
MasterCard: ^5[1-5][0-9]{14}$
American Express: ^3[47][0-9]{13}$
Discover: ^6(?:011|5[0-9]{2})[0-9]{12}$
```

#### Luhn Algorithm Implementation
```python
def luhn_checksum(card_num):
    def digits_of(n):
        return [int(d) for d in str(n)]
    
    digits = digits_of(card_num)
    odd_digits = digits[-1::-2]
    even_digits = digits[-2::-2]
    checksum = sum(odd_digits)
    for d in even_digits:
        checksum += sum(digits_of(d*2))
    return checksum % 10 == 0
```

#### Confidence Calculation
- **0.89**: Luhn valid + brand format + correct length
- **0.68**: Format compliant + correct length
- **0.65**: Basic format match
- **0.35**: Pattern detected but failed validation

### Aadhaar Number Validation

#### Format Requirements
- **Length**: Exactly 12 digits
- **Pattern**: No sequential numbers (111111111111)
- **Structure**: nnnn nnnn nnnn (with optional separators)

#### Verhoeff Algorithm Implementation
```python
def verhoeff_checksum(num):
    """Verhoeff algorithm for Aadhaar validation"""
    c = 0
    for i, digit in enumerate(reversed([int(n) for n in str(num)])):
        c = _verhoeff_table_d[c][_verhoeff_table_p[i % 8][digit]]
    return c == 0
```

#### Confidence Calculation
- **0.85**: Complete Verhoeff validation passed
- **0.35**: Format valid but mathematical validation failed
- **0.20**: Basic pattern match, invalid format

### Email Address Validation

#### RFC 5322 Compliance Levels

**Level 1 - Basic Format**
```regex
^[^@\s]+@[^@\s]+\.[^@\s]+$
```

**Level 2 - Enhanced Format**
```regex
^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$
```

**Level 3 - RFC 5322 Compliant**
```regex
^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$
```

#### Domain Validation
- **TLD Verification**: Valid top-level domain check
- **MX Record**: DNS mail exchange validation (when available)
- **Blacklist Check**: Known invalid domain filtering

#### Confidence Calculation
- **0.84**: RFC compliant + domain validation + TLD verified
- **0.72**: Enhanced format + basic domain check
- **0.58**: Basic format compliance
- **0.42**: Email-like pattern detected
- **0.25**: Weak pattern match

### Phone Number Validation

#### International Format Standards
```regex
# E.164 International Format
^\+[1-9]\d{1,14}$

# US/Canada Format
^(\+1[-.\s]?)?(\([0-9]{3}\)|[0-9]{3})[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}$

# Indian Format  
^(\+91[-.\s]?)?[6-9]\d{9}$
```

#### Validation Layers
1. **Format Compliance**: Pattern matching
2. **Length Validation**: Country-specific length requirements
3. **Area Code Validation**: Valid area code verification
4. **Carrier Validation**: Known carrier prefix validation

#### Confidence Calculation
- **0.82**: Complete international format + area code validation
- **0.71**: Standard domestic format + length validation
- **0.59**: Basic number pattern + length check
- **0.31**: Possible phone pattern detected

### PAN (Permanent Account Number) Validation

#### Format Structure
```
Format: ABCDE1234F
- Positions 1-3: Alphabetic characters
- Position 4: Entity type (P=Person, C=Company, H=HUF, etc.)
- Position 5: Alphabetic character
- Positions 6-9: Numeric characters
- Position 10: Alphabetic check character
```

#### Entity Type Validation
```python
entity_types = {
    'P': 'Individual/Person',
    'C': 'Company', 
    'H': 'Hindu Undivided Family',
    'F': 'Firm',
    'A': 'Association of Persons',
    'T': 'Trust',
    'B': 'Body of Individuals',
    'L': 'Local Authority',
    'J': 'Artificial Juridical Person',
    'G': 'Government'
}
```

#### Confidence Calculation
- **0.87**: Complete format + valid entity type + checksum
- **0.69**: Format valid + uncertain entity type
- **0.28**: Basic pattern match only

## Confidence Score Calculation Methodology

### Scoring Framework
The confidence score is calculated using a weighted combination of multiple validation factors:

```python
def calculate_confidence(validation_results):
    weights = {
        'format_match': 0.20,        # Basic pattern compliance
        'length_validation': 0.15,   # Correct length requirements
        'checksum_validation': 0.35, # Mathematical validation
        'context_analysis': 0.15,    # Surrounding text analysis
        'domain_validation': 0.10,   # External validation
        'historical_accuracy': 0.05  # Past detection accuracy
    }
    
    score = sum(weights[factor] * results[factor] for factor in weights)
    return min(1.0, max(0.0, score))
```

### Confidence Thresholds

#### Production Thresholds
- **≥ 0.80**: **HIGH** - Auto-process, production ready
- **0.60-0.79**: **MEDIUM** - Review recommended
- **0.40-0.59**: **LOW** - Manual verification required
- **< 0.40**: **VERY LOW** - Likely false positive

#### Development Thresholds
- **≥ 0.70**: Accept for testing
- **0.50-0.69**: Flag for review
- **< 0.50**: Reject or manual check

### Context-Aware Scoring

#### Positive Context Indicators (+0.1 to +0.2)
- Column headers: "email", "phone", "card_number"
- Surrounding text: "contact", "payment", "identification"
- Data patterns: Consistent formatting across rows

#### Negative Context Indicators (-0.1 to -0.3)
- Mathematical sequences: 1234567890123456
- Test data patterns: "test@test.com", "1111-1111-1111-1111"
- Invalid domains: @localhost, @test.com, @example.com

## Validation Rules Engine

### Rule Priority System
1. **Critical Rules**: Must pass for any confidence > 0.5
2. **Major Rules**: Significant confidence impact (±0.2)
3. **Minor Rules**: Fine-tuning adjustments (±0.1)
4. **Context Rules**: Environmental factors (±0.15)

### Custom Rule Definition
```yaml
credit_card_rules:
  critical:
    - luhn_validation: required
    - length_range: [13, 19]
  major:
    - brand_pattern: visa|mastercard|amex|discover
    - no_sequential: true
  minor:
    - proper_spacing: preferred
    - no_letters: required
  context:
    - header_keywords: [card, credit, payment]
    - negative_keywords: [test, sample, dummy]
```

## Error Handling and Edge Cases

### Common Edge Cases
1. **Partial Numbers**: "Card ending in 1234"
2. **Mixed Content**: "Email: user@domain.com, Phone: 123-456-7890"
3. **International Formats**: Different country standards
4. **Legacy Systems**: Non-standard historical formats

### Error Recovery
```python
def handle_validation_error(value, pii_type, error):
    """Graceful degradation for validation failures"""
    if error.type == "format_error":
        return {"confidence": 0.20, "status": "format_invalid"}
    elif error.type == "checksum_error":
        return {"confidence": 0.35, "status": "checksum_failed"}
    else:
        return {"confidence": 0.10, "status": "validation_error"}
```

## Performance Standards

### Response Time Requirements
- **Individual Detection**: < 10ms per item
- **Batch Processing**: < 1s per 1000 items
- **Large Files**: < 30s per 10MB file

### Accuracy Requirements
- **Precision**: ≥ 95% (low false positives)
- **Recall**: ≥ 95% (high detection rate)
- **F1-Score**: ≥ 95% (balanced performance)

### Memory Usage
- **Peak Memory**: < 100MB per processing session
- **Cleanup**: Automatic memory management
- **Garbage Collection**: Efficient resource cleanup

## Testing Standards

### Unit Testing
- **Pattern Coverage**: 100% pattern validation
- **Algorithm Testing**: Mathematical validation verification
- **Edge Case Testing**: Boundary condition handling

### Integration Testing  
- **End-to-End**: Complete workflow validation
- **Performance Testing**: Load and stress testing
- **Security Testing**: Vulnerability assessment

### Validation Testing
```python
test_cases = {
    "credit_cards": {
        "valid": ["4532123456789012", "5555555555554444"],
        "invalid": ["1234567890123456", "0000000000000000"],
        "edge_cases": ["4532-1234-5678-9012", "4532 1234 5678 9012"]
    },
    "emails": {
        "valid": ["user@domain.com", "test.email+tag@example.org"],
        "invalid": ["invalid.email", "@domain.com"],
        "edge_cases": ["user@sub.domain.co.uk", "unicode@测试.com"]
    }
}
```

## Compliance and Audit

### Audit Trail
- **Detection Logs**: All PII detection events
- **Confidence Scores**: Historical accuracy tracking  
- **Validation Results**: Pass/fail status recording
- **Performance Metrics**: Processing time and resource usage

### Compliance Reporting
- **Monthly Reports**: Detection accuracy and performance
- **Quarterly Reviews**: Algorithm effectiveness assessment
- **Annual Audits**: Complete system validation and security review

### Documentation Updates
- **Algorithm Changes**: Version-controlled documentation
- **Threshold Adjustments**: Justified confidence modifications
- **Performance Tuning**: Optimization impact documentation

## Future Enhancements

### Planned Improvements
1. **Machine Learning Integration**: ML-based confidence scoring
2. **Advanced Context Analysis**: NLP-powered context understanding
3. **Real-time Validation**: Live external validation APIs
4. **Custom Pattern Support**: User-defined PII pattern registration

### Research Areas
- **Federated Learning**: Privacy-preserving model improvements
- **Differential Privacy**: Enhanced anonymization techniques
- **Homomorphic Encryption**: Encrypted data processing
- **Zero-Knowledge Proofs**: Validation without data exposure
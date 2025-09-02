# Detailed Confidence Calculation System

## Overview
The PII Cleaner application employs a sophisticated multi-factor confidence scoring system that combines pattern matching, mathematical validation, context analysis, and historical accuracy to determine the likelihood that detected text represents genuine PII data.

## Confidence Score Formula

### Base Calculation
```python
confidence_score = (
    format_score * 0.25 +           # Pattern compliance
    validation_score * 0.40 +       # Mathematical/algorithmic validation  
    context_score * 0.20 +          # Surrounding text analysis
    consistency_score * 0.10 +      # Cross-field consistency
    historical_score * 0.05         # Past accuracy for similar patterns
)
```

### Score Normalization
```python
final_confidence = max(0.0, min(1.0, confidence_score))
```

## Detailed Scoring Components

### 1. Format Score (25% Weight)

#### Credit Card Format Scoring
```python
def calculate_credit_card_format_score(value):
    score = 0.0
    
    # Length validation
    digits = re.sub(r'[^0-9]', '', value)
    if 13 <= len(digits) <= 19:
        score += 0.3
    elif 12 <= len(digits) <= 20:
        score += 0.1
    
    # Brand pattern validation
    if re.match(r'^4', digits):  # Visa
        score += 0.4 if len(digits) in [13, 16, 19] else 0.2
    elif re.match(r'^5[1-5]', digits):  # MasterCard
        score += 0.4 if len(digits) == 16 else 0.2
    elif re.match(r'^3[47]', digits):  # American Express
        score += 0.4 if len(digits) == 15 else 0.2
    elif re.match(r'^6(?:011|5)', digits):  # Discover
        score += 0.4 if len(digits) == 16 else 0.2
    
    # Separator consistency
    if re.match(r'^[\d\s-]+$', value):
        score += 0.3
    
    return min(1.0, score)
```

#### Email Format Scoring
```python
def calculate_email_format_score(value):
    score = 0.0
    
    # Basic @ symbol presence
    if '@' in value and value.count('@') == 1:
        score += 0.2
    
    # Local part validation
    local, domain = value.split('@', 1) if '@' in value else (value, '')
    if 1 <= len(local) <= 64:
        score += 0.2
    if re.match(r'^[a-zA-Z0-9._%+-]+$', local):
        score += 0.2
    
    # Domain part validation  
    if domain:
        if re.match(r'^[a-zA-Z0-9.-]+$', domain):
            score += 0.2
        if '.' in domain and len(domain.split('.')[-1]) >= 2:
            score += 0.2
    
    return min(1.0, score)
```

### 2. Validation Score (40% Weight)

#### Mathematical Validation Algorithms

**Luhn Algorithm (Credit Cards)**
```python
def luhn_validation_score(card_number):
    """Returns 1.0 if Luhn valid, 0.0 if invalid"""
    def luhn_checksum(num_str):
        digits = [int(d) for d in num_str if d.isdigit()]
        checksum = 0
        reverse_digits = digits[::-1]
        
        for i, digit in enumerate(reverse_digits):
            if i % 2 == 1:  # Every second digit from right
                doubled = digit * 2
                checksum += doubled if doubled < 10 else doubled - 9
            else:
                checksum += digit
        
        return checksum % 10 == 0
    
    return 1.0 if luhn_checksum(card_number) else 0.0
```

**Verhoeff Algorithm (Aadhaar)**
```python
def verhoeff_validation_score(aadhaar_number):
    """Returns 1.0 if Verhoeff valid, 0.0 if invalid"""
    def verhoeff_checksum(num_str):
        c = 0
        digits = [int(d) for d in reversed(num_str) if d.isdigit()]
        
        for i, digit in enumerate(digits):
            c = _verhoeff_table_d[c][_verhoeff_table_p[i % 8][digit]]
        
        return c == 0
    
    return 1.0 if verhoeff_checksum(aadhaar_number) else 0.0
```

**PAN Entity Validation**
```python
def pan_validation_score(pan_value):
    """Validates PAN entity type and format"""
    if not re.match(r'^[A-Z]{5}[0-9]{4}[A-Z]$', pan_value):
        return 0.0
    
    entity_type = pan_value[3]
    valid_entities = ['P', 'C', 'H', 'F', 'A', 'T', 'B', 'L', 'J', 'G']
    
    if entity_type in valid_entities:
        return 1.0
    else:
        return 0.3  # Format valid but unknown entity
```

### 3. Context Score (20% Weight)

#### Context Analysis Implementation
```python
def calculate_context_score(text, start_pos, end_pos, pii_type):
    """Analyze surrounding text for context clues"""
    context_window = 50  # Characters before and after
    before_text = text[max(0, start_pos - context_window):start_pos].lower()
    after_text = text[end_pos:min(len(text), end_pos + context_window)].lower()
    
    positive_keywords = {
        PiiType.EMAIL: ['email', 'contact', 'mail', 'address', '@'],
        PiiType.PHONE: ['phone', 'mobile', 'tel', 'contact', 'number'],
        PiiType.CREDIT_CARD: ['card', 'credit', 'payment', 'visa', 'mastercard'],
        PiiType.AADHAAR: ['aadhaar', 'uid', 'identity', 'national'],
        PiiType.PAN: ['pan', 'income', 'tax', 'permanent']
    }
    
    negative_keywords = ['test', 'sample', 'dummy', 'fake', 'example', 'lorem']
    
    score = 0.5  # Neutral baseline
    
    # Check for positive context
    for keyword in positive_keywords.get(pii_type, []):
        if keyword in before_text or keyword in after_text:
            score += 0.15
    
    # Check for negative context
    for keyword in negative_keywords:
        if keyword in before_text or keyword in after_text:
            score -= 0.25
    
    return max(0.0, min(1.0, score))
```

#### Column Header Analysis (CSV Data)
```python
def analyze_column_headers(headers, column_index):
    """Boost confidence based on CSV column headers"""
    if column_index >= len(headers):
        return 0.5
    
    header = headers[column_index].lower().strip()
    
    header_mappings = {
        'email': {PiiType.EMAIL: 0.9},
        'phone': {PiiType.PHONE: 0.9},
        'mobile': {PiiType.PHONE: 0.9},
        'card': {PiiType.CREDIT_CARD: 0.9},
        'credit_card': {PiiType.CREDIT_CARD: 0.95},
        'aadhaar': {PiiType.AADHAAR: 0.95},
        'pan': {PiiType.PAN: 0.95},
        'contact': {PiiType.EMAIL: 0.7, PiiType.PHONE: 0.7}
    }
    
    for keyword, type_scores in header_mappings.items():
        if keyword in header:
            return type_scores.get(pii_type, 0.5)
    
    return 0.5
```

### 4. Consistency Score (10% Weight)

#### Cross-Field Validation
```python
def calculate_consistency_score(all_matches, current_match):
    """Check consistency across multiple detected PII items"""
    score = 0.5
    
    # Check for consistent formatting patterns
    same_type_matches = [m for m in all_matches if m.pii_type == current_match.pii_type]
    
    if len(same_type_matches) > 1:
        # Format consistency boost
        formats = [extract_format_pattern(m.matched_text) for m in same_type_matches]
        if len(set(formats)) == 1:  # All same format
            score += 0.3
        elif len(set(formats)) <= 2:  # Minor format variations
            score += 0.1
    
    # Cross-validation with other PII types
    if current_match.pii_type == PiiType.EMAIL:
        # Check if there are corresponding phone numbers
        phone_matches = [m for m in all_matches if m.pii_type == PiiType.PHONE]
        if phone_matches:
            score += 0.2  # Emails often appear with phone numbers
    
    return max(0.0, min(1.0, score))
```

### 5. Historical Score (5% Weight)

#### Pattern Accuracy Tracking
```python
def calculate_historical_score(pattern, pii_type):
    """Use historical accuracy data for similar patterns"""
    # Simulated historical data - in production this would come from a database
    historical_accuracy = {
        PiiType.EMAIL: {
            'strong_pattern': 0.94,
            'medium_pattern': 0.78,
            'weak_pattern': 0.52
        },
        PiiType.CREDIT_CARD: {
            'luhn_valid': 0.96,
            'format_only': 0.71,
            'weak_pattern': 0.43
        }
    }
    
    pattern_strength = classify_pattern_strength(pattern, pii_type)
    return historical_accuracy.get(pii_type, {}).get(pattern_strength, 0.5)
```

## Real-World Examples

### Example 1: High Confidence Credit Card
```
Input: "Payment card: 4532-1234-5678-9012"
Format Score: 0.9 (correct Visa format + separators)
Validation Score: 1.0 (Luhn algorithm passes)
Context Score: 0.8 (keyword "payment card")
Consistency Score: 0.6 (single occurrence)
Historical Score: 0.9 (strong pattern history)

Final Confidence: 0.9 * 0.25 + 1.0 * 0.40 + 0.8 * 0.20 + 0.6 * 0.10 + 0.9 * 0.05 = 0.87
```

### Example 2: Medium Confidence Email
```
Input: "Contact: user123@newdomain.info"
Format Score: 0.8 (good email format)
Validation Score: 0.6 (domain exists but uncommon TLD)
Context Score: 0.9 (keyword "contact")
Consistency Score: 0.5 (single occurrence)
Historical Score: 0.7 (medium pattern history)

Final Confidence: 0.8 * 0.25 + 0.6 * 0.40 + 0.9 * 0.20 + 0.5 * 0.10 + 0.7 * 0.05 = 0.72
```

### Example 3: Low Confidence False Positive
```
Input: "Test data: 1234567890123456"
Format Score: 0.3 (number pattern but wrong length)
Validation Score: 0.0 (Luhn algorithm fails)
Context Score: 0.2 (keyword "test data" - negative indicator)
Consistency Score: 0.4 (inconsistent with other data)
Historical Score: 0.1 (poor pattern history)

Final Confidence: 0.3 * 0.25 + 0.0 * 0.40 + 0.2 * 0.20 + 0.4 * 0.10 + 0.1 * 0.05 = 0.16
```

## Adaptive Thresholds

### Dynamic Threshold Adjustment
```python
def adjust_threshold_for_context(base_threshold, context_factors):
    """Dynamically adjust confidence thresholds based on context"""
    adjusted = base_threshold
    
    # High-security contexts require higher confidence
    if context_factors.get('security_level') == 'high':
        adjusted += 0.15
    
    # Batch processing can tolerate slightly lower confidence
    if context_factors.get('processing_mode') == 'batch':
        adjusted -= 0.05
    
    # Manual review available - can use lower threshold
    if context_factors.get('manual_review_available', False):
        adjusted -= 0.10
    
    return max(0.1, min(0.95, adjusted))
```

### Industry-Specific Adjustments
```python
industry_adjustments = {
    'healthcare': {
        'base_threshold': 0.85,  # HIPAA compliance
        'adjustment_factors': {
            'ssn_detection': +0.10,
            'medical_context': +0.05
        }
    },
    'financial': {
        'base_threshold': 0.90,  # PCI DSS compliance
        'adjustment_factors': {
            'credit_card': +0.05,
            'bank_account': +0.10
        }
    },
    'general': {
        'base_threshold': 0.75,  # Standard confidence
        'adjustment_factors': {}
    }
}
```

## Algorithm-Specific Confidence Details

### Credit Card Confidence Matrix

| Validation Level | Luhn Valid | Luhn Invalid |
|-----------------|------------|--------------|
| **Perfect Format + Brand** | 0.89 | 0.35 |
| **Good Format** | 0.68 | 0.25 |
| **Basic Pattern** | 0.65 | 0.15 |
| **Weak Pattern** | 0.35 | 0.05 |

### Aadhaar Confidence Matrix

| Validation Level | Verhoeff Valid | Verhoeff Invalid |
|-----------------|----------------|------------------|
| **12 Digits + Format** | 0.85 | 0.20 |
| **12 Digits Only** | 0.35 | 0.10 |
| **Pattern Match** | 0.20 | 0.05 |

### Email Confidence Breakdown

| Component | Score Range | Description |
|-----------|-------------|-------------|
| **RFC 5322 Compliant** | 0.80-0.84 | Full RFC compliance |
| **Enhanced Pattern** | 0.65-0.72 | Good format validation |
| **Basic Pattern** | 0.45-0.58 | Minimal requirements |
| **Domain Validation** | +0.15 | Valid domain check |
| **TLD Verification** | +0.10 | Known TLD validation |
| **MX Record Check** | +0.20 | Mail server validation |

### Phone Number Confidence Factors

| Factor | Weight | Score Impact |
|--------|--------|--------------|
| **International Format** | 0.3 | +0.25 |
| **Area Code Valid** | 0.25 | +0.20 |
| **Length Correct** | 0.2 | +0.15 |
| **Separator Consistency** | 0.15 | +0.10 |
| **Country Code** | 0.1 | +0.05 |

### PAN Confidence Calculation
```python
def calculate_pan_confidence(pan_value):
    score = 0.0
    
    # Format validation (40% weight)
    if re.match(r'^[A-Z]{5}[0-9]{4}[A-Z]$', pan_value):
        score += 0.4
    
    # Entity type validation (35% weight)
    entity_type = pan_value[3] if len(pan_value) > 3 else ''
    valid_entities = ['P', 'C', 'H', 'F', 'A', 'T', 'B', 'L', 'J', 'G']
    
    if entity_type in valid_entities:
        score += 0.35
    elif entity_type.isalpha():
        score += 0.15  # Valid letter but unknown entity
    
    # Pattern consistency (25% weight)
    if pan_value[:2].isalpha() and pan_value[4].isalpha():
        score += 0.25
    
    return min(1.0, score)
```

## Context-Aware Adjustments

### Semantic Analysis
```python
def semantic_context_analysis(surrounding_text, pii_type):
    """Advanced semantic analysis of context"""
    
    # NLP-style keyword weighting
    context_keywords = {
        PiiType.EMAIL: {
            'strong_positive': ['email', 'e-mail', 'contact', 'reach'],
            'positive': ['communication', 'correspondence', 'notify'],
            'negative': ['test', 'example', 'sample', 'dummy'],
            'strong_negative': ['fake', 'invalid', 'placeholder']
        },
        PiiType.CREDIT_CARD: {
            'strong_positive': ['payment', 'card', 'credit', 'transaction'],
            'positive': ['billing', 'purchase', 'order', 'checkout'],
            'negative': ['test', 'sample', 'demo'],
            'strong_negative': ['invalid', 'fake', 'dummy']
        }
    }
    
    keywords = context_keywords.get(pii_type, {})
    score = 0.5  # Neutral baseline
    
    text = surrounding_text.lower()
    
    # Apply keyword weights
    for keyword in keywords.get('strong_positive', []):
        if keyword in text:
            score += 0.20
    
    for keyword in keywords.get('positive', []):
        if keyword in text:
            score += 0.10
    
    for keyword in keywords.get('negative', []):
        if keyword in text:
            score -= 0.15
    
    for keyword in keywords.get('strong_negative', []):
        if keyword in text:
            score -= 0.30
    
    return max(0.0, min(1.0, score))
```

### Structural Context Analysis
```python
def analyze_data_structure(row_data, column_index, pii_type):
    """Analyze data structure for context clues"""
    score = 0.5
    
    # Check column header if available
    headers = getattr(row_data, 'headers', [])
    if headers and column_index < len(headers):
        header_score = analyze_column_header(headers[column_index], pii_type)
        score = (score + header_score) / 2
    
    # Check data consistency across rows
    column_values = [row[column_index] for row in row_data if len(row) > column_index]
    if len(column_values) > 1:
        # Pattern consistency
        patterns = [extract_pattern(value) for value in column_values[:10]]
        consistency = len(set(patterns)) / len(patterns) if patterns else 1
        score += (1 - consistency) * 0.2  # More consistent = higher score
    
    return max(0.0, min(1.0, score))
```

## False Positive Reduction

### Common False Positive Patterns
```python
false_positive_patterns = {
    PiiType.CREDIT_CARD: [
        r'^1{13,19}$',      # All ones
        r'^0{13,19}$',      # All zeros
        r'^1234567890+$',   # Sequential numbers
        r'^9999999999+$',   # All nines
    ],
    PiiType.PHONE: [
        r'^1{10,15}$',      # All ones
        r'^0{10,15}$',      # All zeros
        r'^123456789+$',    # Sequential
    ],
    PiiType.EMAIL: [
        r'.*@(test|example|sample|localhost)\..*',
        r'.*@.*\.test$',
        r'user@domain\.com$'
    ]
}

def check_false_positive(value, pii_type):
    """Return penalty score for likely false positives"""
    patterns = false_positive_patterns.get(pii_type, [])
    
    for pattern in patterns:
        if re.match(pattern, value, re.IGNORECASE):
            return -0.40  # Significant confidence penalty
    
    return 0.0  # No penalty
```

### Test Data Detection
```python
def detect_test_data_patterns(value, context):
    """Identify and penalize obvious test data"""
    test_indicators = [
        'test', 'sample', 'demo', 'example', 'placeholder',
        'dummy', 'fake', 'mock', 'lorem', 'ipsum'
    ]
    
    penalty = 0.0
    value_lower = value.lower()
    context_lower = context.lower()
    
    for indicator in test_indicators:
        if indicator in value_lower:
            penalty += 0.25
        if indicator in context_lower:
            penalty += 0.15
    
    return -min(0.50, penalty)  # Cap penalty at 50%
```

## Calibration and Tuning

### A/B Testing Framework
```python
def ab_test_confidence_thresholds():
    """Framework for testing different confidence thresholds"""
    test_groups = {
        'conservative': {'threshold': 0.85, 'weight_validation': 0.50},
        'balanced': {'threshold': 0.75, 'weight_validation': 0.40},
        'aggressive': {'threshold': 0.65, 'weight_validation': 0.30}
    }
    
    # Measure precision, recall, and F1-score for each group
    results = {}
    for group, config in test_groups.items():
        results[group] = measure_detection_performance(config)
    
    return results
```

### Continuous Learning
```python
def update_confidence_weights(feedback_data):
    """Adjust confidence calculation weights based on user feedback"""
    
    # Analyze false positive/negative rates by component
    component_accuracy = {
        'format': calculate_component_accuracy(feedback_data, 'format'),
        'validation': calculate_component_accuracy(feedback_data, 'validation'),
        'context': calculate_component_accuracy(feedback_data, 'context')
    }
    
    # Adjust weights to optimize overall accuracy
    new_weights = optimize_weights(component_accuracy)
    return new_weights
```

## Quality Assurance

### Confidence Score Validation
```python
def validate_confidence_scores(test_dataset):
    """Ensure confidence scores correlate with actual accuracy"""
    
    confidence_buckets = {
        'very_high': (0.85, 1.0),
        'high': (0.75, 0.85),
        'medium': (0.60, 0.75),
        'low': (0.40, 0.60),
        'very_low': (0.0, 0.40)
    }
    
    for bucket_name, (min_conf, max_conf) in confidence_buckets.items():
        bucket_matches = [m for m in test_dataset if min_conf <= m.confidence < max_conf]
        actual_accuracy = calculate_actual_accuracy(bucket_matches)
        expected_accuracy = (min_conf + max_conf) / 2
        
        assert abs(actual_accuracy - expected_accuracy) < 0.10, \
            f"Confidence calibration error in {bucket_name} bucket"
```

### Performance Monitoring
```python
def monitor_confidence_performance():
    """Real-time monitoring of confidence score effectiveness"""
    
    metrics = {
        'average_confidence': calculate_average_confidence(),
        'confidence_distribution': calculate_confidence_distribution(),
        'accuracy_by_confidence': calculate_accuracy_by_confidence_range(),
        'processing_time_impact': measure_confidence_calculation_overhead()
    }
    
    # Alert on significant deviations
    if metrics['average_confidence'] < 0.60:
        alert("Low average confidence detected - review thresholds")
    
    return metrics
```

## Best Practices

### Implementation Guidelines
1. **Always validate mathematically** when algorithms are available
2. **Use context clues** to improve accuracy
3. **Implement fallback scoring** for edge cases
4. **Monitor and adjust** confidence thresholds regularly
5. **Document threshold changes** with justification

### Testing Recommendations
1. **Comprehensive test suites** covering all PII types
2. **Edge case validation** for boundary conditions
3. **Performance testing** under load
4. **Accuracy validation** against known datasets
5. **False positive analysis** for common mistakes

### Deployment Considerations
1. **Environment-specific thresholds** for different deployments
2. **Gradual threshold adjustment** based on feedback
3. **A/B testing** for threshold optimization
4. **Monitoring dashboards** for real-time performance tracking
5. **Rollback procedures** for confidence calculation changes

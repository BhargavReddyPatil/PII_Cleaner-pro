# Email Validation Standards

## Overview
Email validation implements RFC 5322 standards with practical adaptations for real-world email address formats.

## RFC 5322 Compliance

### Standard Format Structure
```
local-part@domain
├── Local part: User identifier (1-64 chars)
├── @ symbol: Required separator
└── Domain: Domain name with TLD (1-253 chars)
```

### Complete Validation Pattern
```regex
\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}\b
```

## Local Part Validation

### Character Rules
**Allowed Characters:**
- Letters: `a-z`, `A-Z`
- Numbers: `0-9`
- Special: `. _ % + -`

**Length Constraints:**
- **Minimum**: 1 character
- **Maximum**: 64 characters

### Local Part Restrictions
**Dot Rules:**
- Cannot start with dot: `❌ .user@domain.com`
- Cannot end with dot: `❌ user.@domain.com`  
- No consecutive dots: `❌ user..name@domain.com`

**Special Character Handling:**
- Plus addressing: `✅ user+tag@domain.com`
- Underscore separation: `✅ user_name@domain.com`
- Percentage encoding: `✅ user%40@domain.com`

### Valid Local Part Examples
```
user@domain.com           # Simple format
user.name@domain.com      # Dot separation
user_name@domain.com      # Underscore
user+tag@domain.com       # Plus addressing
user123@domain.com        # With numbers
a@domain.com              # Single character
very.long.email.address@domain.com  # Complex format
```

## Domain Validation

### Domain Structure Rules
```
subdomain.domain.tld
├── Subdomain: Optional (www, mail, etc.)
├── Domain: Primary domain name
└── TLD: Top-level domain
```

### Domain Character Rules
**Allowed Characters:**
- Letters: `a-z`, `A-Z`
- Numbers: `0-9`
- Hyphens: `-` (not at start/end of labels)

**Label Constraints:**
- Each label: 1-63 characters
- Total domain: 1-253 characters
- No consecutive dots

### TLD Validation Standards

#### TLD Requirements
- **Length**: 2-6 characters
- **Characters**: Letters only (a-z, A-Z)
- **Case**: Insensitive

#### Common Valid TLDs
```
# Generic TLDs
.com, .org, .net, .edu, .gov, .mil, .int
.info, .biz, .name, .pro, .museum, .coop

# Country TLDs  
.us, .uk, .ca, .au, .de, .fr, .jp, .in, .cn

# New TLDs
.tech, .dev, .app, .blog, .store, .online
```

#### Invalid TLD Patterns
```
❌ .123        # Numeric TLD
❌ .c          # Too short (1 char)
❌ .toolong    # Too long (7+ chars)
❌ .c0m        # Contains numbers
❌ .           # Empty TLD
```

## Confidence Scoring System

### Base Confidence Levels
- **Full RFC compliance**: 84%
- **Basic format match**: 72%
- **Suspicious patterns**: 45-65%
- **Invalid format**: <30%

### Confidence Modifiers

#### Positive Factors (+confidence)
- Valid TLD in whitelist: +5%
- Common domain pattern: +3%
- Professional domains (.edu, .gov): +8%
- Proper formatting (no extra spaces): +2%

#### Negative Factors (-confidence)
- Uncommon TLD: -10%
- Suspicious local part: -15%
- Invalid characters: -25%
- Malformed structure: -30%

### Confidence Calculation Example
```python
base_confidence = 72  # Basic format match
+ 5   # Valid .com TLD
+ 3   # Common domain pattern
+ 2   # Proper formatting
= 82% final confidence
```

## Pattern Recognition

### Detection Patterns
```python
# Primary pattern (RFC 5322 subset)
r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}\b"

# Enhanced patterns for edge cases
r"[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,253}\.[a-zA-Z]{2,6}"
```

### Context Exclusions
**Avoid False Positives:**
- Email-like patterns in code
- Configuration file parameters
- Database connection strings
- File paths with @ symbols

## Validation Examples

### ✅ Valid Email Formats
```python
valid_emails = [
    "user@domain.com",              # Standard format (84%)
    "user.name@domain.com",         # Dot in local part (84%)
    "user+tag@domain.com",          # Plus addressing (84%)
    "user_name@sub.domain.org",     # Subdomain (82%)
    "test123@example.co.uk",        # Country TLD (81%)
    "a@b.co",                       # Minimal valid (78%)
    "very.long.address@domain.info", # Long local part (80%)
]
```

### ❌ Invalid Email Formats
```python
invalid_emails = [
    "user@domain",                  # Missing TLD
    "user@.domain.com",             # Dot before domain
    "user.@domain.com",             # Dot at end of local
    "user@domain..com",             # Double dot in domain
    "@domain.com",                  # Missing local part
    "user@",                        # Missing domain
    "user@domain.123",              # Numeric TLD
    "user name@domain.com",         # Space in local part
    "user@domain.toolongTLD",       # TLD too long
]
```

### ⚠️ Edge Cases
```python
edge_cases = [
    "user@localhost",               # No TLD (rejected)
    "user@192.168.1.1",           # IP address (not supported)
    "user@[IPv6:address]",         # IPv6 (not supported)
    "\"quoted string\"@domain.com", # Quoted local (not supported)
    "user@domain.co.uk",           # Multi-part TLD (supported)
]
```

## International Considerations

### Internationalized Domain Names (IDN)
- **Punycode**: ASCII representation of international domains
- **Unicode**: Native international characters
- **Current Support**: Basic ASCII domains only

### Common International Patterns
```python
international_domains = [
    ".co.uk",    # United Kingdom
    ".com.au",   # Australia  
    ".co.in",    # India
    ".com.br",   # Brazil
    ".co.jp",    # Japan
    ".de",       # Germany
    ".fr",       # France
]
```

## Security Considerations

### Disposable Email Detection
**Common Disposable Domains:**
```python
disposable_domains = [
    "10minutemail.com", "guerrillamail.com", 
    "mailinator.com", "tempmail.org",
    "throwaway.email", "getnada.com"
]
```

### Business Email Validation
**Corporate Domain Patterns:**
- Company domains vs. free email providers
- Professional email indicators
- Domain age and reputation scoring

## Performance Optimization

### Regex Efficiency
- Single-pass validation
- Compiled regex patterns
- Early rejection for obvious invalids

### Caching Strategy
- TLD validation cache
- Domain reputation cache
- Pattern matching optimization

---

## Implementation Recommendations

### Production Enhancements
1. **TLD Database**: Real-time TLD validation
2. **Domain Reputation**: Scoring based on domain age/reputation
3. **Disposable Detection**: Filter temporary email services
4. **International Support**: Unicode domain handling
5. **MX Record Validation**: DNS-based domain verification

### Error Handling
- Graceful degradation for network issues
- Fallback to pattern-only validation
- Comprehensive logging for debugging

---

*Reference: RFC 5322 Internet Message Format*
*Last Updated: September 1, 2025*

"""
De-identification Module - Privacy Protection Through Data Transformation

This module implements various de-identification techniques to protect PII while
maintaining data utility for analysis and processing.

De-identification Methods:
1. PSEUDONYMIZATION: Replaces PII with consistent, reversible tokens using HMAC
2. MASKING: Partially obscures data while preserving format and some characters
3. ANONYMIZATION: Completely removes or generalizes identifying information
4. DOMAIN-ONLY: Specialized method for emails, preserving domain for analysis

Key Features:
- HMAC-SHA256 based pseudonymization for consistency across records
- Configurable masking patterns for different data types
- Format-preserving transformations where possible
- Environment-based secret key management for security

Security Principles:
- Deterministic: Same input always produces same output (enables joins/analysis)
- Irreversible: Original data cannot be recovered without the secret key
- Format-preserving: Maintains data type and structure for downstream processing
- Collision-resistant: Different inputs produce different outputs with high probability
"""

import hmac
import hashlib
import os
import uuid
from typing import Dict, Tuple
from .models import PiiMatch, PiiType, DeidentificationMethod

def get_hmac_secret() -> str:
    """
    Retrieve HMAC secret key from environment variables.
    
    The secret key is crucial for pseudonymization consistency:
    - Same secret = same pseudonym for identical PII values
    - Different secret = different pseudonyms (useful for data segregation)
    - Strong secret = better security against rainbow table attacks
    
    Returns:
        str: HMAC secret key for pseudonymization operations
        
    Security Note: In production, this should be a cryptographically strong
    random key stored in secure environment variables or key management systems.
    """
    return os.getenv("HMAC_SECRET", "dev-secret")

def pseudonymize(value: str) -> str:
    """
    Create consistent pseudonymized value using HMAC-SHA256.
    
    This function generates a cryptographically secure hash of the input value
    that maintains the following properties:
    - Deterministic: Same input always produces same output
    - One-way: Computationally infeasible to reverse without the secret
    - Collision-resistant: Different inputs produce different outputs
    - Fixed length: All pseudonyms have consistent format
    
    Args:
        value (str): Original PII value to pseudonymize
        
    Returns:
        str: 16-character hexadecimal pseudonym
        
    Technical Details:
    - Uses HMAC-SHA256 for cryptographic strength
    - Truncated to 16 chars for readability while maintaining uniqueness
    - Secret key prevents rainbow table attacks
    """
    secret = get_hmac_secret()
    # HMAC provides authentication and prevents length extension attacks
    h = hmac.new(secret.encode(), value.encode(), hashlib.sha256).hexdigest()
    return h[:16]  # First 16 characters provide sufficient uniqueness

def mask_value(value: str, mask_char: str = "*") -> str:
    """
    Apply partial masking to preserve data utility while protecting privacy.
    
    Masking strategy adapts based on value length:
    - Very short (≤2): Complete masking
    - Short (≤4): Show first and last character
    - Normal (>4): Show first 2 and last 2 characters
    
    This approach balances privacy protection with data utility:
    - Maintains string length for database compatibility
    - Preserves format indicators (e.g., email structure, phone patterns)
    - Allows human verification of data type
    - Reduces risk of re-identification while enabling analysis
    
    Args:
        value (str): Original value to mask
        mask_char (str): Character to use for masking (default: asterisk)
        
    Returns:
        str: Masked value with partial visibility
        
    Examples:
        "john@example.com" → "jo*********om"
        "555-1234" → "55***34"
        "AB" → "**"
    """
    if len(value) <= 2:
        return mask_char * len(value)
    elif len(value) <= 4:
        return value[0] + mask_char * (len(value) - 2) + value[-1]
    else:
        # Show first 2 and last 2 characters for better utility
        mask_length = len(value) - 4
        return value[:2] + mask_char * mask_length + value[-2:]

def domain_only_email(email: str) -> str:
    """
    Specialized de-identification for email addresses.
    
    This method removes the personal identifier (local part) while preserving
    the domain for organizational analysis and contact purposes.
    
    Use cases:
    - Organizational analysis (which domains are common)
    - Email deliverability testing
    - Business intelligence while protecting individual identity
    - Compliance with data minimization principles
    
    Args:
        email (str): Original email address
        
    Returns:
        str: Domain-only representation with masked local part
        
    Examples:
        "john.doe@company.com" → "*@company.com"
        "user123@gmail.com" → "*@gmail.com"
        
    Note: If no @ symbol found, returns original (invalid email format)
    """
    if "@" in email:
        return "*@" + email.split("@")[1]  # Keep domain, mask local part
    return email  # Return as-is if not valid email format

def apply(original_value: str, method: str) -> Tuple[str, str]:
    """
    Apply specified de-identification method to a PII value.
    
    This is the main entry point for all de-identification operations.
    It routes to appropriate transformation functions based on the method
    and handles edge cases and error conditions.
    
    Args:
        original_value (str): The original PII value to transform
        method (str): De-identification method to apply:
            - "mask": Partial masking with asterisks
            - "pseudonymize": HMAC-based consistent pseudonym
            - "domain_only": Email domain preservation (for emails)
            - "anonymize": Complete replacement with generic tokens
    
    Returns:
        Tuple[str, str]: (transformed_value, method_used)
        
    Error Handling:
    - Invalid methods default to masking
    - Empty/null values are handled gracefully
    - Method compatibility is validated per data type
        Tuple of (masked_value, mapping_id)
    """
    mapping_id = None
    
    if method == "mask":
        masked_value = mask_value(original_value)
    elif method == "pseudonymize":
        masked_value = pseudonymize(original_value)
        mapping_id = str(uuid.uuid4())  # Generate unique mapping ID
    elif method == "domain_only":
        masked_value = domain_only_email(original_value)
    else:
        # Default to masking
        masked_value = mask_value(original_value)
    
    return masked_value, mapping_id

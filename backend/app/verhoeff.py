"""
Verhoeff algorithm implementation for Aadhaar number validation.

The Verhoeff algorithm uses a dihedral group of order 10 (D5) and is more
sophisticated than the Luhn algorithm, providing better error detection.
"""


class VerhoeffAlgorithm:
    """Implementation of the Verhoeff checksum algorithm."""
    
    # Multiplication table for dihedral group D5
    MULTIPLICATION_TABLE = [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
        [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
        [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
        [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
        [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
        [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
        [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
        [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
        [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    ]
    
    # Permutation table for position-based transformations
    PERMUTATION_TABLE = [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
        [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
        [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
        [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
        [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
        [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
        [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
    ]
    
    # Inverse table for final checksum calculation
    INVERSE_TABLE = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9]
    
    @classmethod
    def calculate_checksum(cls, number_str: str) -> int:
        """
        Calculate the Verhoeff checksum for a given number string.
        
        Args:
            number_str: String of digits (without checksum)
            
        Returns:
            The calculated checksum digit (0-9)
        """
        if not number_str or not number_str.isdigit():
            raise ValueError("Input must be a non-empty string of digits")
        
        checksum = 0
        # Process digits from right to left (reverse order)
        for i, digit in enumerate(reversed(number_str)):
            digit_val = int(digit)
            # Position is i+1 because we're calculating checksum for position 0
            pos = (i + 1) % 8  # Cycle through positions 0-7
            transformed = cls.PERMUTATION_TABLE[pos][digit_val]
            checksum = cls.MULTIPLICATION_TABLE[checksum][transformed]
        
        return cls.INVERSE_TABLE[checksum]
    
    @classmethod
    def validate(cls, number_str: str) -> bool:
        """
        Validate a complete number (including checksum) using Verhoeff algorithm.
        
        Args:
            number_str: Complete number string including checksum
            
        Returns:
            True if the number is valid, False otherwise
        """
        if not number_str or not number_str.isdigit():
            return False
        
        if len(number_str) < 2:
            return False
        
        try:
            checksum = 0
            # Process all digits from right to left
            for i, digit in enumerate(reversed(number_str)):
                digit_val = int(digit)
                pos = i % 8  # Cycle through positions 0-7
                transformed = cls.PERMUTATION_TABLE[pos][digit_val]
                checksum = cls.MULTIPLICATION_TABLE[checksum][transformed]
            
            return checksum == 0
        except (ValueError, IndexError):
            return False
    
    @classmethod
    def generate_valid_number(cls, base_number: str) -> str:
        """
        Generate a valid number by appending the correct checksum.
        
        Args:
            base_number: Number without checksum
            
        Returns:
            Complete number with checksum appended
        """
        checksum = cls.calculate_checksum(base_number)
        return base_number + str(checksum)


def validate_aadhaar(aadhaar: str) -> bool:
    """
    Validate an Aadhaar number using the Verhoeff algorithm.
    
    Aadhaar numbers are 12 digits long and use Verhoeff checksum.
    The last digit is the checksum calculated from the first 11 digits.
    
    Args:
        aadhaar: Aadhaar number string (can include spaces/dashes)
        
    Returns:
        True if valid, False otherwise
    """
    # Clean the input - remove spaces, dashes, and other non-digit characters
    cleaned = ''.join(c for c in aadhaar if c.isdigit())
    
    # Aadhaar must be exactly 12 digits
    if len(cleaned) != 12:
        return False
    
    # Aadhaar cannot start with 0 or 1
    if cleaned[0] in ['0', '1']:
        return False
    
    # Use Verhoeff algorithm to validate the complete number
    return VerhoeffAlgorithm.validate(cleaned)


def generate_aadhaar_checksum(first_11_digits: str) -> str:
    """
    Generate the checksum digit for the first 11 digits of an Aadhaar number.
    
    Args:
        first_11_digits: First 11 digits of Aadhaar number
        
    Returns:
        The checksum digit as a string
    """
    if not first_11_digits or len(first_11_digits) != 11 or not first_11_digits.isdigit():
        raise ValueError("Input must be exactly 11 digits")
    
    if first_11_digits[0] in ['0', '1']:
        raise ValueError("Aadhaar number cannot start with 0 or 1")
    
    checksum = VerhoeffAlgorithm.calculate_checksum(first_11_digits)
    return str(checksum)


if __name__ == "__main__":
    # Test cases for demonstration
    test_cases = [
        "234123456789",  # Should be valid with proper checksum
        "123456789012",  # Should be invalid (starts with 1)
        "023456789012",  # Should be invalid (starts with 0)
        "987654321098",  # Test another case
    ]
    
    print("Verhoeff Algorithm Test Cases:")
    print("-" * 40)
    
    for test_num in test_cases:
        if len(test_num) == 12:
            # Full number - validate
            is_valid = validate_aadhaar(test_num)
            print(f"{test_num}: {'Valid' if is_valid else 'Invalid'}")
        elif len(test_num) == 11:
            # Generate checksum
            try:
                checksum = generate_aadhaar_checksum(test_num)
                full_number = test_num + checksum
                print(f"{test_num} -> {full_number}")
            except ValueError as e:
                print(f"{test_num}: Error - {e}")
    
    # Demonstrate with a known valid example
    base = "23412345678"  # First 11 digits
    checksum = generate_aadhaar_checksum(base)
    full_aadhaar = base + checksum
    is_valid = validate_aadhaar(full_aadhaar)
    
    print(f"\nDemo: {base} + {checksum} = {full_aadhaar} (Valid: {is_valid})")

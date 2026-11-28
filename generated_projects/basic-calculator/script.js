// script.js - Calculator functionality

// Encapsulate calculator logic in a class
class Calculator {
    constructor(displayElement) {
        this.displayElement = displayElement;
        this.clear();
    }

    // Reset calculator state
    clear() {
        this.expression = '';
        this.updateDisplay('0');
    }

    // Remove last character
    backspace() {
        if (this.expression.length > 0) {
            this.expression = this.expression.slice(0, -1);
            this.updateDisplay(this.expression || '0');
        }
    }

    // Append a character (digit, operator, or dot)
    append(char) {
        // Prevent multiple consecutive operators (except minus for negative numbers)
        const operators = '+-*/';
        const lastChar = this.expression.slice(-1);
        if (operators.includes(char)) {
            if (this.expression === '' && char !== '-') {
                // Do not allow starting expression with an operator other than minus
                return;
            }
            if (operators.includes(lastChar) && !(char === '-' && lastChar !== '-')) {
                // Replace the previous operator with the new one
                this.expression = this.expression.slice(0, -1);
            }
        }

        // Prevent multiple dots in a single number segment
        if (char === '.') {
            const parts = this.expression.split(/[\+\-\*\/]/);
            const currentNumber = parts[parts.length - 1];
            if (currentNumber.includes('.')) {
                return;
            }
        }

        this.expression += char;
        this.updateDisplay(this.expression);
    }

    // Evaluate the current expression safely
    evaluate() {
        if (this.expression === '') {
            return;
        }

        // Replace any accidental leading zeros (e.g., "001+2")
        const sanitized = this.expression.replace(/(^|[^\d])0+(\d)/g, '$1$2');

        try {
            // Use Function constructor for evaluation; it's safer than eval for this limited use
            // Only allow digits, operators, parentheses, and decimal points
            if (!/^[\d\.\+\-\*\/\(\)\s]+$/.test(sanitized)) {
                throw new Error('Invalid characters in expression');
            }

            // eslint-disable-next-line no-new-func
            const result = Function(`'use strict'; return (${sanitized})`)();

            if (typeof result !== 'number' || !isFinite(result) || isNaN(result)) {
                throw new Error('Math error');
            }

            // Limit result to reasonable decimal places
            const formatted = Number.isInteger(result) ? result.toString() : result.toFixed(10).replace(/\.?0+$/, '');
            this.expression = formatted;
            this.updateDisplay(formatted);
        } catch (e) {
            this.updateDisplay('Error');
            this.expression = '';
        }
    }

    // Update the calculator display
    updateDisplay(value) {
        this.displayElement.textContent = value;
    }
}

// Initialize calculator once DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    const display = document.getElementById('display');
    if (!display) {
        console.error('Calculator display element with id "display" not found.');
        return;
    }

    const calc = new Calculator(display);

    // Button handling
    const buttons = document.querySelectorAll('.btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            const value = btn.getAttribute('data-value');

            switch (value) {
                case 'C':
                    calc.clear();
                    break;
                case '⌫':
                case '←':
                    calc.backspace();
                    break;
                case '=':
                    calc.evaluate();
                    break;
                default:
                    if (value) {
                        calc.append(value);
                    }
                    break;
            }
        });
    });

    // Keyboard support
    document.addEventListener('keydown', (e) => {
        const key = e.key;

        if (key >= '0' && key <= '9') {
            calc.append(key);
        } else if (['+', '-', '*', '/'].includes(key)) {
            calc.append(key);
        } else if (key === '.' ) {
            calc.append(key);
        } else if (key === 'Enter' || key === '=') {
            e.preventDefault();
            calc.evaluate();
        } else if (key === 'Backspace') {
            e.preventDefault();
            calc.backspace();
        } else if (key === 'Escape') {
            e.preventDefault();
            calc.clear();
        } else if (key === '(' || key === ')') {
            calc.append(key);
        }
    });
});
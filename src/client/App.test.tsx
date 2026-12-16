import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Starter client scaffold', () => {
  it('renders the 3Doctor Dashboard heading', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /Dashboard อสม\. — สสอ\.สอง/i }),
    ).toBeInTheDocument();
  });
});

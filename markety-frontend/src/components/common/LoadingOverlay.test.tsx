import { render, screen } from '@testing-library/react';
import { LoadingOverlay } from './LoadingOverlay';

describe('LoadingOverlay', () => {
  it('renders a status spinner', () => {
    render(<LoadingOverlay />);

    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});

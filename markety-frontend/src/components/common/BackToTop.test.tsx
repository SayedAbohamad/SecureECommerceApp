import { render, screen, fireEvent, act } from '@testing-library/react';
import { BackToTop } from './BackToTop';

describe('BackToTop', () => {
  const scrollToMock = jest.fn();

  beforeEach(() => {
    window.scrollTo = scrollToMock;
    scrollToMock.mockClear();
    Object.defineProperty(window, 'pageYOffset', { value: 0, writable: true, configurable: true });
  });

  it('is hidden when the page has not scrolled', () => {
    render(<BackToTop />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('appears once the page scrolls past the threshold and scrolls to top on click', () => {
    render(<BackToTop />);

    Object.defineProperty(window, 'pageYOffset', { value: 400, writable: true, configurable: true });
    act(() => {
      fireEvent.scroll(window);
    });

    const button = screen.getByRole('button');
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('hides again once scrolled back above the threshold', () => {
    render(<BackToTop />);

    Object.defineProperty(window, 'pageYOffset', { value: 400, writable: true, configurable: true });
    act(() => {
      fireEvent.scroll(window);
    });
    expect(screen.getByRole('button')).toBeInTheDocument();

    Object.defineProperty(window, 'pageYOffset', { value: 0, writable: true, configurable: true });
    act(() => {
      fireEvent.scroll(window);
    });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

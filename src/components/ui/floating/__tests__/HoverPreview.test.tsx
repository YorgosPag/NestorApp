import * as React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { HoverPreview } from '../HoverPreview';

function Harness({ onIntent }: { readonly onIntent?: () => void }) {
  return (
    <HoverPreview content={<p>Κάρτα</p>} onIntent={onIntent}>
      <a href="/x">Σύνδεσμος</a>
    </HoverPreview>
  );
}

describe('HoverPreview', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('εστίαση πληκτρολογίου ανοίγει, Escape κλείνει', async () => {
    const user = userEvent.setup();
    const onIntent = jest.fn();
    render(<Harness onIntent={onIntent} />);
    expect(screen.queryByText('Κάρτα')).not.toBeInTheDocument();
    await user.tab();
    expect(await screen.findByText('Κάρτα')).toBeInTheDocument();
    expect(onIntent).toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Κάρτα')).not.toBeInTheDocument();
  });

  it('ποντίκι: ανοίγει μετά την καθυστέρηση και όχι πριν', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const onIntent = jest.fn();
    render(<Harness onIntent={onIntent} />);
    await user.pointer({ target: screen.getByText('Σύνδεσμος') });
    act(() => {
      jest.advanceTimersByTime(200);
    });
    expect(onIntent).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Κάρτα')).not.toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByText('Κάρτα')).toBeInTheDocument();
  });

  it('αφή (touch): δεν ανοίγει ούτε ζητά πρόθεση', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime, pointerEventsCheck: 0 });
    const onIntent = jest.fn();
    render(<Harness onIntent={onIntent} />);
    const link = screen.getByText('Σύνδεσμος');
    await user.pointer({ keys: '[TouchA>]', target: link });
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Κάρτα')).not.toBeInTheDocument();
    expect(onIntent).not.toHaveBeenCalled();
  });
});

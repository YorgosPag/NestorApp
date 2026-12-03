import { createKeyBatcher, KeyBatchMissingError } from '../create-key-batcher';

type Found = Readonly<Record<string, string>>;

function setup(maxBatch = 3, windowMs = 16, answer: (keys: readonly string[]) => Promise<Found> = async (keys) =>
  Object.fromEntries(keys.map((key) => [key, `v:${key}`]))) {
  const fetchBatch = jest.fn(answer);
  return { fetchBatch, batcher: createKeyBatcher<string>({ fetchBatch, maxBatch, windowMs }) };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('createKeyBatcher', () => {
  it('κλειδιά μέσα στο παράθυρο ⇒ ΜΙΑ κλήση, κάθε καλών τη δική του τιμή', async () => {
    const { fetchBatch, batcher } = setup();
    const a = batcher.load('a');
    const b = batcher.load('b');
    expect(fetchBatch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(16);
    await expect(a).resolves.toBe('v:a');
    await expect(b).resolves.toBe('v:b');
    expect(fetchBatch).toHaveBeenCalledTimes(1);
    expect(fetchBatch).toHaveBeenCalledWith(['a', 'b']);
  });

  it('ίδιο κλειδί δύο φορές ⇒ μία φορά στην κλήση, και οι δύο καλούντες παίρνουν τιμή', async () => {
    const { fetchBatch, batcher } = setup();
    const first = batcher.load('a');
    const second = batcher.load('a');
    jest.advanceTimersByTime(16);
    await expect(Promise.all([first, second])).resolves.toEqual(['v:a', 'v:a']);
    expect(fetchBatch).toHaveBeenCalledWith(['a']);
  });

  it('γεμάτη παρτίδα φεύγει ΑΜΕΣΩΣ, χωρίς να περιμένει το παράθυρο· το επόμενο κλειδί σε νέα', async () => {
    const { fetchBatch, batcher } = setup(2);
    void batcher.load('a');
    void batcher.load('b');
    expect(fetchBatch).toHaveBeenCalledTimes(1);
    expect(fetchBatch).toHaveBeenLastCalledWith(['a', 'b']);
    const c = batcher.load('c');
    jest.advanceTimersByTime(16);
    await expect(c).resolves.toBe('v:c');
    expect(fetchBatch).toHaveBeenCalledTimes(2);
    expect(fetchBatch).toHaveBeenLastCalledWith(['c']);
  });

  it('κλειδί που λείπει από την απάντηση ⇒ KeyBatchMissingError ΜΟΝΟ γι\' αυτό', async () => {
    const { batcher } = setup(3, 16, async () => ({ a: 'v:a' }));
    const a = batcher.load('a');
    const gone = batcher.load('gone');
    jest.advanceTimersByTime(16);
    await expect(a).resolves.toBe('v:a');
    await expect(gone).rejects.toBeInstanceOf(KeyBatchMissingError);
  });

  it('σφάλμα της κλήσης ⇒ απορρίπτονται όλοι οι καλούντες της παρτίδας', async () => {
    const boom = new Error('boom');
    const { batcher } = setup(3, 16, async () => {
      throw boom;
    });
    const a = batcher.load('a');
    const b = batcher.load('b');
    jest.advanceTimersByTime(16);
    await expect(a).rejects.toBe(boom);
    await expect(b).rejects.toBe(boom);
  });

  it('κλειδί ονόματος ιδιότητας του Object (`toString`) που λείπει ⇒ απουσία, όχι κληρονομημένη τιμή', async () => {
    const { batcher } = setup(3, 16, async () => ({}));
    const proto = batcher.load('toString');
    jest.advanceTimersByTime(16);
    await expect(proto).rejects.toBeInstanceOf(KeyBatchMissingError);
  });
});

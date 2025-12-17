// Minimal local storage service for transactions
export function createLocalTransaction(transaction) {
  try {
    const key = 'aether_budget';
    const stored = JSON.parse(localStorage.getItem(key) || '[]');
    const next = [{ id: Date.now(), ...transaction }, ...stored];
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch (e) {
    console.warn('createLocalTransaction failed', e);
    return null;
  }
}

export function getLocalTransactions() {
  try {
    return JSON.parse(localStorage.getItem('aether_budget') || '[]');
  } catch (e) {
    return [];
  }
}

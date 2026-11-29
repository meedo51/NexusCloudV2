import Papa from 'papaparse';

self.addEventListener('message', async (e: MessageEvent) => {
  const payload = e.data;
  const file: File | Blob | string = payload?.file ?? (payload instanceof Blob || typeof payload === 'string' ? payload : payload?.data);

  if (!file) {
    self.postMessage({
      data: [],
      errors: [{ message: 'No valid File or Blob provided to DataStudio worker' }]
    });
    return;
  }

  // Handle JSON files or JSON string content
  const isJson = (file instanceof File && file.name.endsWith('.json')) ||
    (file instanceof Blob && file.type.includes('json')) ||
    (typeof file === 'string' && (file.trim().startsWith('[') || file.trim().startsWith('{')));

  if (isJson) {
    try {
      const text = typeof file === 'string' ? file : await (file as Blob).text();
      const parsed = JSON.parse(text);
      const data = Array.isArray(parsed) ? parsed : [parsed];
      self.postMessage({
        data,
        errors: [],
        meta: { fields: data.length > 0 ? Object.keys(data[0]) : [] }
      });
      return;
    } catch (err: any) {
      self.postMessage({
        data: [],
        errors: [{ message: err?.message || 'JSON parse error' }]
      });
      return;
    }
  }

  // Parse CSV via PapaParse with header, dynamicTyping, and skipEmptyLines
  Papa.parse(file as any, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
    complete: (results) => {
      self.postMessage({
        data: results.data,
        errors: results.errors,
        meta: results.meta
      });
    },
    error: (err: Error) => {
      self.postMessage({
        data: [],
        errors: [{ message: err.message }]
      });
    }
  });
});


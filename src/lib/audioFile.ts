// Read a local file:// recording into base64 via React Native's native XHR +
// FileReader. We avoid expo-file-system for the READ on purpose: in Expo Go the
// JS FS APIs are scoped to a sub-folder and reject the recorder's cache/Audio
// path ("missing READ permission"), while native XHR reads it fine.
export function audioUriToBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', uri, true);
    xhr.responseType = 'blob';
    xhr.onload = () => {
      // file:// reads report status 0 on success in React Native.
      if (xhr.status !== 0 && (xhr.status < 200 || xhr.status >= 300)) {
        reject(new Error(`Could not read recording (${xhr.status}).`));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result); // data:<mime>;base64,XXXX
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not encode recording.'));
      reader.readAsDataURL(xhr.response as Blob);
    };
    xhr.onerror = () => reject(new Error('Could not read recording.'));
    xhr.send();
  });
}

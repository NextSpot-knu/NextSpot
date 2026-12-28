/** 브라우저에서 만든 파일을 내려받는다(정적 export 라 내보내기 서버 라우트가 없다). */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 바로 회수하면 일부 브라우저가 내려받기를 시작하기 전에 URL 이 사라진다.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

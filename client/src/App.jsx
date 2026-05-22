import { useState, useRef } from "react";

const PLACEHOLDER_EXAMPLES = [
  "s3://br-s3-documents/driving_license/file.png",
  "https://br-s3-documents.s3.us-east-1.amazonaws.com/driving_license/file.png",
];

function parseS3UrlClient(url) {
  url = url.trim();
  const s3 = url.match(/^s3:\/\/([^/]+)\/(.+)$/i);
  if (s3) return { bucket: s3[1], key: s3[2] };

  const https = url.match(/^https?:\/\/([^.]+)\.s3[^.]*\.amazonaws\.com\/(.+)$/i);
  if (https) return { bucket: https[1], key: https[2] };

  const path = url.match(/^https?:\/\/s3[^.]*\.amazonaws\.com\/([^/]+)\/(.+)$/i);
  if (path) return { bucket: path[1], key: path[2] };

  return null;
}

function getFilename(key) {
  return key.split("/").pop();
}

export default function App() {
  const [input, setValue] = useState("");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  async function handleFetch(urlOverride) {
    const url = (urlOverride ?? input).trim();
    if (!url) return;

    setError("");

    const parsed = parseS3UrlClient(url);
    if (!parsed) {
      setError("Cannot parse URL. Use s3://bucket/key or the https:// virtual-hosted style.");
      return;
    }

    setLoading(true);

    try {
      const proxyUrl = `/api/image?url=${encodeURIComponent(url)}`;

      // Do a HEAD-like check by fetching and inspecting status
      const res = await fetch(proxyUrl);
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(body.error || `HTTP ${res.status}`);
      }

      const contentType = res.headers.get("content-type") || "";
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);

      setHistory((prev) => [
        {
          id: Date.now(),
          originalUrl: url,
          proxyUrl,
          objectUrl,
          contentType,
          bucket: parsed.bucket,
          key: parsed.key,
          filename: getFilename(parsed.key),
        },
        ...prev,
      ]);

      setValue("");
      inputRef.current?.focus();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") handleFetch();
  }

  function removeItem(id) {
    setHistory((prev) => {
      const item = prev.find((i) => i.id === id);
      if (item?.objectUrl) URL.revokeObjectURL(item.objectUrl);
      return prev.filter((i) => i.id !== id);
    });
  }

  return (
    <div style={styles.page}>
      {/* Header */}
      <header style={styles.header}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>🪣</span>
          <span style={styles.logoText}>S3 Image Tester</span>
        </div>
        <p style={styles.subtitle}>Paste an S3 URL to preview the image</p>
      </header>

      {/* Input area */}
      <div style={styles.inputCard}>
        <div style={styles.inputRow}>
          <input
            ref={inputRef}
            style={styles.input}
            type="text"
            value={input}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="s3://bucket/path/to/image.png  or  https://bucket.s3.region.amazonaws.com/…"
            spellCheck={false}
            autoComplete="off"
            disabled={loading}
          />
          <button
            style={{ ...styles.button, opacity: loading ? 0.6 : 1 }}
            onClick={() => handleFetch()}
            disabled={loading || !input.trim()}
          >
            {loading ? "Loading…" : "Fetch"}
          </button>
        </div>

        {error && (
          <div style={styles.errorBox}>
            <span style={{ marginRight: 8 }}>⚠️</span>{error}
          </div>
        )}

        <div style={styles.examples}>
          <span style={styles.exampleLabel}>Examples: </span>
          {PLACEHOLDER_EXAMPLES.map((ex, i) => (
            <button
              key={i}
              style={styles.exampleChip}
              onClick={() => { setValue(ex); inputRef.current?.focus(); }}
            >
              {ex.startsWith("s3://") ? "s3://" : "https://"}…
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {history.length === 0 && !loading && (
        <div style={styles.empty}>
          <div style={styles.emptyIcon}>🖼️</div>
          <p>No images fetched yet. Paste a URL above and hit Fetch.</p>
        </div>
      )}

      <div style={styles.grid}>
        {history.map((item) => (
          <div key={item.id} style={styles.card}>
            <div style={styles.cardHeader}>
              <span style={styles.filename} title={item.key}>{item.filename}</span>
              <button style={styles.removeBtn} onClick={() => removeItem(item.id)} title="Remove">✕</button>
            </div>

            <div style={styles.imageWrap}>
              <img
                src={item.objectUrl}
                alt={item.filename}
                style={styles.image}
                loading="lazy"
              />
            </div>

            <div style={styles.meta}>
              <MetaRow label="Bucket" value={item.bucket} />
              <MetaRow label="Key" value={item.key} truncate />
              <MetaRow label="Type" value={item.contentType} />
            </div>

            <div style={styles.cardFooter}>
              <a href={item.proxyUrl} download={item.filename} style={styles.downloadLink}>
                ⬇ Download
              </a>
              <button
                style={styles.copyBtn}
                onClick={() => navigator.clipboard.writeText(item.originalUrl)}
              >
                Copy URL
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MetaRow({ label, value, truncate }) {
  return (
    <div style={styles.metaRow}>
      <span style={styles.metaLabel}>{label}</span>
      <span
        style={{ ...styles.metaValue, ...(truncate ? styles.truncate : {}) }}
        title={truncate ? value : undefined}
      >
        {value}
      </span>
    </div>
  );
}

const styles = {
  page: {
    maxWidth: 1100,
    margin: "0 auto",
    padding: "32px 20px 60px",
  },
  header: {
    marginBottom: 28,
  },
  logo: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 6,
  },
  logoIcon: {
    fontSize: 28,
  },
  logoText: {
    fontSize: 24,
    fontWeight: 700,
    letterSpacing: "-0.5px",
    color: "#f8fafc",
  },
  subtitle: {
    fontSize: 14,
    color: "#94a3b8",
    marginLeft: 38,
  },
  inputCard: {
    background: "#1e2330",
    border: "1px solid #2d3748",
    borderRadius: 12,
    padding: "20px 24px",
    marginBottom: 32,
  },
  inputRow: {
    display: "flex",
    gap: 10,
  },
  input: {
    flex: 1,
    background: "#0f1117",
    border: "1px solid #374151",
    borderRadius: 8,
    color: "#e2e8f0",
    fontSize: 14,
    padding: "10px 14px",
    outline: "none",
    fontFamily: "monospace",
    transition: "border-color 0.2s",
  },
  button: {
    background: "#3b82f6",
    border: "none",
    borderRadius: 8,
    color: "#fff",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
    padding: "10px 22px",
    transition: "background 0.2s",
    whiteSpace: "nowrap",
  },
  errorBox: {
    marginTop: 12,
    background: "#2d1515",
    border: "1px solid #7f1d1d",
    borderRadius: 7,
    color: "#fca5a5",
    fontSize: 13,
    padding: "9px 14px",
    display: "flex",
    alignItems: "center",
  },
  examples: {
    marginTop: 12,
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  exampleLabel: {
    fontSize: 12,
    color: "#64748b",
  },
  exampleChip: {
    background: "#1a2035",
    border: "1px solid #2d3748",
    borderRadius: 5,
    color: "#7dd3fc",
    cursor: "pointer",
    fontSize: 11,
    padding: "3px 9px",
    fontFamily: "monospace",
  },
  empty: {
    textAlign: "center",
    padding: "60px 20px",
    color: "#475569",
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: 20,
  },
  card: {
    background: "#1e2330",
    border: "1px solid #2d3748",
    borderRadius: 12,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 16px",
    borderBottom: "1px solid #2d3748",
  },
  filename: {
    fontSize: 13,
    fontWeight: 600,
    color: "#e2e8f0",
    maxWidth: "85%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  removeBtn: {
    background: "none",
    border: "none",
    color: "#64748b",
    cursor: "pointer",
    fontSize: 14,
    padding: "2px 6px",
    borderRadius: 4,
  },
  imageWrap: {
    background: "#111827",
    minHeight: 200,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    maxWidth: "100%",
    maxHeight: 340,
    objectFit: "contain",
    display: "block",
  },
  meta: {
    padding: "12px 16px",
    borderTop: "1px solid #2d3748",
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  metaRow: {
    display: "flex",
    gap: 8,
    fontSize: 12,
  },
  metaLabel: {
    color: "#64748b",
    minWidth: 46,
    fontWeight: 600,
  },
  metaValue: {
    color: "#94a3b8",
    fontFamily: "monospace",
    wordBreak: "break-all",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: 220,
  },
  cardFooter: {
    display: "flex",
    gap: 8,
    padding: "10px 16px",
    borderTop: "1px solid #2d3748",
  },
  downloadLink: {
    background: "#1a2035",
    border: "1px solid #2d3748",
    borderRadius: 6,
    color: "#7dd3fc",
    fontSize: 12,
    padding: "5px 12px",
    textDecoration: "none",
    fontWeight: 500,
  },
  copyBtn: {
    background: "#1a2035",
    border: "1px solid #2d3748",
    borderRadius: 6,
    color: "#94a3b8",
    cursor: "pointer",
    fontSize: 12,
    padding: "5px 12px",
    fontWeight: 500,
  },
};

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { S3Client, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

const s3 = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

/**
 * Parse either format into { bucket, key }:
 *   s3://bucket-name/path/to/file.png
 *   https://bucket-name.s3.region.amazonaws.com/path/to/file.png
 */
function parseS3Url(url) {
  url = url.trim();

  // s3://bucket/key
  const s3Protocol = url.match(/^s3:\/\/([^/]+)\/(.+)$/i);
  if (s3Protocol) {
    return { bucket: s3Protocol[1], key: s3Protocol[2] };
  }

  // https://bucket.s3.region.amazonaws.com/key
  const httpsVirtualHosted = url.match(
    /^https?:\/\/([^.]+)\.s3[^.]*\.amazonaws\.com\/(.+)$/i
  );
  if (httpsVirtualHosted) {
    return { bucket: httpsVirtualHosted[1], key: httpsVirtualHosted[2] };
  }

  // https://s3.region.amazonaws.com/bucket/key  (path-style)
  const httpsPathStyle = url.match(
    /^https?:\/\/s3[^.]*\.amazonaws\.com\/([^/]+)\/(.+)$/i
  );
  if (httpsPathStyle) {
    return { bucket: httpsPathStyle[1], key: httpsPathStyle[2] };
  }

  return null;
}

// GET /api/image?url=<s3_url>
// Proxies the S3 object back to the browser with the correct Content-Type.
app.get("/api/image", async (req, res) => {
  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: "Missing `url` query parameter." });
  }

  const parsed = parseS3Url(url);
  if (!parsed) {
    return res.status(400).json({
      error: "Could not parse S3 URL. Accepted formats: s3://bucket/key or https://bucket.s3.region.amazonaws.com/key",
    });
  }

  const { bucket, key } = parsed;

  try {
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const response = await s3.send(command);

    // Forward content type so browser renders the image correctly
    const contentType = response.ContentType || "application/octet-stream";
    res.setHeader("Content-Type", contentType);

    if (response.ContentLength) {
      res.setHeader("Content-Length", response.ContentLength);
    }

    // Pipe the S3 readable stream directly to the HTTP response
    response.Body.pipe(res);
  } catch (err) {
    console.error("S3 fetch error:", err);

    if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ error: "Object not found in S3." });
    }
    if (err.name === "AccessDenied" || err.$metadata?.httpStatusCode === 403) {
      return res.status(403).json({ error: "Access denied. Check your AWS credentials and bucket permissions." });
    }

    res.status(500).json({ error: err.message || "Failed to fetch from S3." });
  }
});

// POST /api/parse  — returns the parsed bucket + key without fetching the object
app.post("/api/parse", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: "Missing `url` in body." });

  const parsed = parseS3Url(url);
  if (!parsed) return res.status(400).json({ error: "Could not parse S3 URL." });

  res.json(parsed);
});

app.listen(PORT, () => {
  console.log(`S3 Image Tester server running on http://localhost:${PORT}`);
});

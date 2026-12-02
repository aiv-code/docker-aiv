import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import tables, lineage, impact, schema, history, query, scan, overview, attribution

app = FastAPI(
    title="AWS Data Lineage Platform",
    version="1.0.0",
    description="Serverless, AWS-native data lineage and impact analysis for Glue/Athena/S3.",
)

# CORS: the frontend (localhost:3000 in dev) runs on a different origin
# than the API (localhost:8000), and browsers block cross-origin fetch
# calls by default without this. Override CORS_ORIGINS (comma-separated)
# in production instead of using the wide-open dev default.
_cors_origins = os.environ.get("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(tables.router, tags=["tables"])
app.include_router(lineage.router, tags=["lineage"])
app.include_router(impact.router, tags=["impact"])
app.include_router(schema.router, tags=["schema"])
app.include_router(history.router, tags=["history"])
app.include_router(query.router, tags=["query"])
app.include_router(scan.router, tags=["scan"])
app.include_router(overview.router, tags=["overview"])
app.include_router(attribution.router, tags=["attribution"])


@app.get("/health")
def health():
    return {"status": "ok"}

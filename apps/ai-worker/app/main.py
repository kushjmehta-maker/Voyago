from fastapi import FastAPI

from app.schemas import ExtractRequest, ExtractResponse
from app.extraction import run_extraction

app = FastAPI(title="Voyago AI Worker", version="0.2.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": "0.2.0"}


@app.post("/extract", response_model=ExtractResponse)
async def extract(req: ExtractRequest) -> ExtractResponse:
    return await run_extraction(req)

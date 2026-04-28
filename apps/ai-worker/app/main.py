from fastapi import FastAPI

app = FastAPI(title="Voyago AI Worker", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": "0.1.0"}

FROM python:3.13-slim-trixie
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gdal-bin && rm -rf /var/lib/apt/lists/*
COPY analysis/requirements-ndvi-audit.txt analysis/requirements-sunlight.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements-sunlight.txt "psycopg[binary]>=3.2,<4"
COPY analysis ./analysis
COPY scripts/import-trails ./scripts/import-trails
ENV PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python", "-m", "analysis.operations_worker"]

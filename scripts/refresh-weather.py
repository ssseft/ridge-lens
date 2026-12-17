"""Run the Compose backend's KMA importer on the host when Docker cannot reach KMA."""
import argparse
import json
import os
import subprocess
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("mountain", help="Registered mountain ID")
args = parser.parse_args()
compose = ["docker", "compose"]
services = json.loads(subprocess.check_output(
    compose + ["config", "--format", "json"]
))["services"]
backend = services["backend"]["environment"]
db = services["db"]["environment"]["POSTGRES_DB"]
address = subprocess.check_output(compose + ["port", "db", "5432"], text=True).strip()
if not address.startswith("127.0.0.1:") or not backend.get("KMA_API_KEY"):
    parser.error("Check the local DB port and KMA_API_KEY in Compose.")

env = os.environ.copy()
for key in ("RIDGELENS_DB_USER", "RIDGELENS_DB_PASSWORD", "KMA_API_KEY"):
    env[key] = backend[key]
env["RIDGELENS_DB_URL"] = f"jdbc:postgresql://{address}/{db}"
end = datetime.now(timezone(timedelta(hours=9))).replace(minute=0, second=0, microsecond=0)
start = end - timedelta(hours=6)
with tempfile.TemporaryDirectory() as directory:
    jar = Path(directory) / "ridge-lens.jar"
    subprocess.run(compose + ["cp", "backend:/app/ridge-lens.jar", str(jar)], check=True)
    subprocess.run([
        "java", "-Djava.net.preferIPv4Stack=true", "-Djdk.tls.client.protocols=TLSv1.2",
        "-jar", str(jar), "--spring.flyway.enabled=false", "--spring.main.web-application-type=none",
        "--ridgelens.weather.import=true", f"--mountain={args.mountain}",
        f"--from={start.isoformat()}", f"--to={end.isoformat()}",
    ], env=env, check=True)

"""Render the SAM template offline with the Windows SAM CLI runtime."""
import json
import os
import re
import sys
from pathlib import Path

os.environ["AWS_DEFAULT_REGION"] = "ap-southeast-2"
os.environ["AWS_EC2_METADATA_DISABLED"] = "true"

from samtranslator.translator.transform import transform
from samtranslator.yaml_helper import yaml_parse


class LocalPolicies:
    def load(self):
        return {}


def render(uri):
    if not re.fullmatch(r"s3://[a-z0-9.-]+/cloud-[0-9A-F]{12}\.zip", uri):
        raise ValueError("Expected a private S3 artifact URI")
    root = Path(__file__).resolve().parent.parent
    template = (root / "infrastructure/cloud.yaml").read_text(encoding="utf8")
    source = yaml_parse(template.replace("../backend/dist/cloud.zip", uri))
    result = transform(source, {}, LocalPolicies())
    timer = result["Resources"]["IngestTimer"]["Properties"]
    if timer["State"] == "ENABLED" and not timer.get("EndDate"):
        raise ValueError("Bound the nursery schedule before enabling it")
    return result


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(json.dumps(render(sys.argv[1])), encoding="utf8")

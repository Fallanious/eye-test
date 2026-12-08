from unittest.mock import Mock

from services import storage


def test_reuse_client_but_sign_each_request(monkeypatch):
    sdk = Mock()
    monkeypatch.setattr(storage, "boto3", sdk)
    monkeypatch.setenv("S3_BUCKET", "films")
    monkeypatch.setenv("AWS_REGION", "us-east-1")
    storage._regional_client.cache_clear()
    try:
        storage.presign_get_url("first.mp4", 60)
        storage.presign_get_url("second.mp4", 120)
        sdk.client.assert_called_once_with("s3", region_name="us-east-1")
        sign = sdk.client.return_value.generate_presigned_url
        assert sign.call_count == 2
        sign.assert_called_with("get_object", Params={"Bucket": "films", "Key": "second.mp4"}, ExpiresIn=120)
        monkeypatch.setenv("AWS_REGION", "us-east-2")
        storage.s3_client()
        assert sdk.client.call_count == 2
        monkeypatch.setattr(storage.os, "getpid", lambda: -1)
        storage.s3_client()
        assert sdk.client.call_count == 3
    finally:
        storage._regional_client.cache_clear()

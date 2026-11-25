from httpx import AsyncClient

ME_URL = "/api/v1/users/me"
REGISTER_URL = "/api/v1/auth/register"

async def test_get_me_unauthorized(client: AsyncClient):
    no_token_response = await client.get(ME_URL)
    assert no_token_response.status_code == 401

    garbage_token_resp = await client.get(
        ME_URL,
        headers={"Authorization": "Bearer totally.invalid.token"},
    )
    assert garbage_token_resp.status_code == 401


async def test_get_me_success(client: AsyncClient):
    payload = {
        'email': 'me@me.mq',
        'password': 'password',
    }

    reg_resp = await client.post(REGISTER_URL, json=payload)
    token = reg_resp.json()['access_token']

    response = await client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data['email'] == 'me@me.mq'
    assert 'hashed_password' not in data

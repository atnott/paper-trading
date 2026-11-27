from httpx import AsyncClient

ME_URL = "/api/v1/users/me"
REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
ALL_USERS = "/api/v1/users"

async def test_get_me_unauthorized(client: AsyncClient):
    no_token_response = await client.get(ME_URL)
    assert no_token_response.status_code == 401

    garbage_token_resp = await client.get(
        ME_URL,
        headers={"Authorization": "Bearer totally.invalid.token"},
    )
    assert garbage_token_resp.status_code == 401


async def test_get_me_success(client: AsyncClient, user_auth: dict):

    response = await client.get(
        ME_URL,
        headers=user_auth['headers'],
    )

    assert response.status_code == 200
    data = response.json()
    assert data['email'] == user_auth['email']
    assert 'hashed_password' not in data

async def test_get_users_forbidden_for_regular_user(client: AsyncClient, user_auth: dict):

    response = await client.get(
        ALL_USERS,
        headers=user_auth['headers'],
    )
    assert response.status_code == 403


async def test_get_users_forbidden_for_admin_user(
    client: AsyncClient, 
    admin_auth: dict,
):
    response = await client.get(
        ALL_USERS,
        headers=admin_auth['headers'],
    )

    assert response.status_code == 200

async def test_inactive_user_gets(client: AsyncClient, create_user):
    banned = await create_user(email='ban@example.com', is_active=False)

    me_response = await client.get(ME_URL, headers=banned['headers'])
    assert me_response.status_code == 403

    login_response = await client.post(
        LOGIN_URL,
        json={'email': banned['email'], 'password': banned['password']}
    )
    assert login_response.status_code == 403

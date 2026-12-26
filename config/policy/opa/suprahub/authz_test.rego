package suprahub.authz

test_default_deny if {
	not allow with input as {"principalId": "u1", "roles": [], "action": "read", "resource": "screen"}
}

test_member_read if {
	allow with input as {"principalId": "u1", "roles": ["member"], "action": "read", "resource": "screen"}
}

test_member_write_denied if {
	not allow with input as {"principalId": "u1", "roles": ["member"], "action": "write", "resource": "screen"}
}

test_admin_allowed if {
	allow with input as {"principalId": "u1", "roles": ["platform-admin"], "action": "write", "resource": "screen"}
}

package suprahub.authz

# Policy-as-code foundation for SupraSec authorization decisions.
# Default-deny; deterministic code remains the authority until the PDP
# seam is wired to OPA in its own slice (see #7736). Input shape mirrors
# PlatformContext identity: {principalId, roles[], action, resource}.
default allow := false

allow if {
	some role in input.roles
	role == "platform-admin"
}

allow if {
	some role in input.roles
	role == "member"
	input.action == "read"
}

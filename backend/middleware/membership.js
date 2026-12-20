function isMember(group, user) {
  return group?.members?.some(member => String(member.userID) === user.id) ?? false;
}

module.exports = { isMember };

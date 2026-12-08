const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.user.findMany({ select: { id: true, first_name: true, last_name: true, email: true }, take: 20 })
  .then(users => {
    users.forEach(u => console.log(u.id, `${u.first_name} ${u.last_name}`, u.email));
    p.$disconnect();
  })
  .catch(e => { console.error(e.message); p.$disconnect(); });

'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const imageFileIdColumn = {
      type: Sequelize.STRING(26),
      allowNull: true,
      references: {
        model: 'file_storages',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    };
    return queryInterface.sequelize.transaction(async t => {
      await queryInterface.addColumn('items', 'image_file_id', {
        ...imageFileIdColumn,
        transaction: t
      });
      await queryInterface.addColumn('stores', 'image_file_id', {
        ...imageFileIdColumn,
        transaction: t
      });
    })

  },

  async down(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async t => {
      await queryInterface.removeColumn('stores', 'image_file_id', {transaction: t});
      await queryInterface.removeColumn('items', 'image_file_id', {transaction: t});
    })
  },
};

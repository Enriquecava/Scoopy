class AddBatchIdToProductIdentifications < ActiveRecord::Migration[8.1]
  def up
    add_column :product_identifications, :batch_id, :string
    execute <<~SQL
      UPDATE product_identifications
      SET batch_id = 'legacy-' || id::text
    SQL
    change_column_null :product_identifications, :batch_id, false
    remove_index :product_identifications, name: "index_product_identifications_on_active_user"
    add_index :product_identifications, [ :user_id, :batch_id ]
  end

  def down
    remove_index :product_identifications, [ :user_id, :batch_id ]
    add_index :product_identifications,
              :user_id,
              unique: true,
              where: "status IN ('pending', 'processing')",
              name: "index_product_identifications_on_active_user"
    remove_column :product_identifications, :batch_id
  end
end
